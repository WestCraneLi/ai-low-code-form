import { defineEventHandler, readBody, createError } from 'h3'
import { $fetch } from 'ofetch'

type ProviderKey = 'gpt' | 'gemini' | 'deepseek' | 'claude-code' | 'glm' | 'qwen'

interface GenerateRequestBody {
  provider: ProviderKey
  model: string
  apiKey: string
  requirement: string
  systemPrompt: string
  compact?: boolean
}

interface ProviderStrategy {
  buildRequest: (payload: GenerateRequestBody) => {
    url: string
    body: Record<string, unknown>
    headers: Record<string, string>
  }
  parseResponse: (response: Record<string, any>) => string
}

const providerStrategies: Record<ProviderKey, ProviderStrategy> = {
  gpt: {
    buildRequest(payload) {
      return {
        url: 'https://api.openai.com/v1/chat/completions',
        headers: {
          Authorization: `Bearer ${payload.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: {
          model: payload.model,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: buildMessages(payload),
        },
      }
    },
    parseResponse(response) {
      return response.choices?.[0]?.message?.content ?? ''
    },
  },
  deepseek: {
    buildRequest(payload) {
      return {
        url: 'https://api.deepseek.com/chat/completions',
        headers: {
          Authorization: `Bearer ${payload.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: {
          model: payload.model,
          temperature: 0.2,
          stream: false,
          messages: buildMessages(payload),
        },
      }
    },
    parseResponse(response) {
      return response.choices?.[0]?.message?.content ?? ''
    },
  },
  glm: {
    buildRequest(payload) {
      return {
        url: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
        headers: {
          Authorization: `Bearer ${payload.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: {
          model: payload.model,
          temperature: 0.2,
          messages: buildMessages(payload),
        },
      }
    },
    parseResponse(response) {
      return response.choices?.[0]?.message?.content ?? ''
    },
  },
  qwen: {
    buildRequest(payload) {
      return {
        url: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
        headers: {
          Authorization: `Bearer ${payload.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: {
          model: payload.model,
          temperature: 0.2,
          messages: buildMessages(payload),
        },
      }
    },
    parseResponse(response) {
      return response.choices?.[0]?.message?.content ?? ''
    },
  },
  gemini: {
    buildRequest(payload) {
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${payload.model}:generateContent?key=${payload.apiKey}`,
        headers: {
          'Content-Type': 'application/json',
        },
        body: {
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `${buildSystemInstruction(payload)}\n\n需求: ${payload.requirement}`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        },
      }
    },
    parseResponse(response) {
      return response.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
    },
  },
  'claude-code': {
    buildRequest(payload) {
      return {
        url: 'https://api.anthropic.com/v1/messages',
        headers: {
          'x-api-key': payload.apiKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: {
          model: payload.model,
          max_tokens: 2048,
          temperature: 0.2,
          system: buildSystemInstruction(payload),
          messages: [
            {
              role: 'user',
              content: payload.requirement,
            },
          ],
        },
      }
    },
    parseResponse(response) {
      const firstBlock = response.content?.[0]
      if (firstBlock?.type === 'text')
        return firstBlock.text

      return ''
    },
  },
}

export default defineEventHandler(async (event) => {
  const payload = await readBody<GenerateRequestBody>(event)

  if (!payload?.provider || !payload.model || !payload.apiKey)
    throw createError({ statusCode: 400, statusMessage: 'provider、model、apiKey 均为必填项' })

  if (!payload.requirement)
    throw createError({ statusCode: 400, statusMessage: '请描述表单需求' })

  const strategy = providerStrategies[payload.provider]
  if (!strategy)
    throw createError({ statusCode: 400, statusMessage: `暂不支持模型 ${payload.provider}` })

  try {
    const request = strategy.buildRequest(payload)
    const response = await $fetch<Record<string, any>>(request.url, {
      method: 'POST',
      headers: request.headers,
      body: request.body,
    })

    const rawText = strategy.parseResponse(response)
    const schema = safeParseJson(rawText)

    if (!schema)
      throw createError({ statusCode: 422, statusMessage: '模型返回内容无法解析为 JSON，请优化提示词' })

    return {
      schema,
      rawText,
      provider: payload.provider,
      model: payload.model,
    }
  } catch (error) {
    console.error('AI 调用失败', error)

    if (error instanceof Error && 'statusCode' in error)
      throw error

    throw createError({ statusCode: 500, statusMessage: '调用模型失败，请检查 API Key 或提示词' })
  }
})

function buildMessages(payload: GenerateRequestBody) {
  return [
    {
      role: 'system',
      content: buildSystemInstruction(payload),
    },
    {
      role: 'user',
      content: payload.requirement,
    },
  ]
}

function buildSystemInstruction(payload: GenerateRequestBody) {
  const instruction = payload.systemPrompt?.trim() ?? ''
  const suffix = `输出 JSON 示例:
{
  "formProps": { ... },
  "formItems": [{ "id": "field-1", "type": "input", "label": "名称" }]
}`

  return `${instruction}\n\n${suffix}`
}

function safeParseJson(text: string) {
  if (!text)
    return null

  const exact = tryParse(text)
  if (exact)
    return exact

  const snippet = extractJsonFromText(text)
  return tryParse(snippet)
}

function tryParse(text?: string | null) {
  if (!text)
    return null

  try {
    return JSON.parse(text)
  } catch (error) {
    return null
  }
}

function extractJsonFromText(text: string) {
  const start = text.indexOf('{')
  if (start === -1)
    return ''

  let depth = 0
  for (let i = start; i < text.length; i += 1) {
    const char = text[i]
    if (char === '{')
      depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0)
        return text.slice(start, i + 1)
    }
  }

  return ''
}
