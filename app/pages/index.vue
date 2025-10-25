<script setup lang="ts">
import { reactive, ref, computed, watch } from 'vue'
import {
  ElButton,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElSkeleton,
  ElSpace,
  ElSwitch,
  ElTooltip,
} from 'element-plus'
import { CopyDocument, View } from '@element-plus/icons-vue'
import Render from '~/components/render.vue'

type ProviderKey = 'gpt' | 'gemini' | 'deepseek' | 'claude-code' | 'glm' | 'qwen'

interface ProviderOption {
  label: string
  value: ProviderKey
  defaultModel: string
  doc: string
}

const PROVIDERS: ProviderOption[] = [
  { label: 'OpenAI · GPT', value: 'gpt', defaultModel: 'gpt-4o-mini', doc: 'https://platform.openai.com/' },
  { label: 'Google · Gemini', value: 'gemini', defaultModel: 'gemini-1.5-flash', doc: 'https://ai.google.dev/' },
  { label: 'DeepSeek', value: 'deepseek', defaultModel: 'deepseek-chat', doc: 'https://platform.deepseek.com/' },
  { label: 'Anthropic · Claude Code', value: 'claude-code', defaultModel: 'claude-3.5-sonnet', doc: 'https://www.anthropic.com/' },
  { label: '智谱 · GLM', value: 'glm', defaultModel: 'glm-4-plus', doc: 'https://open.bigmodel.cn/' },
  { label: '阿里 · 通义千问 (Qwen)', value: 'qwen', defaultModel: 'qwen-plus', doc: 'https://dashscope.aliyun.com/' },
]

interface GeneratePayload {
  provider: ProviderKey
  model: string
  apiKey: string
  systemPrompt: string
  requirement: string
  compact?: boolean
}

const defaultRequirement = '请为“校园活动报名”场景生成一个包含基本信息、联系方式和活动偏好的多步骤表单。'
const defaultSystemPrompt = `你是一名资深的表单设计工程师，请始终返回 JSON，结构包含 formProps、formItems。
formItems 中每个字段需要：id、type、label、field、defaultValue、componentProps、rules。
如无特殊说明，默认使用 Element Plus 组件，type 可为 input|select|switch|checkbox|radio|upload|number|date|time。
请勿输出 markdown，仅输出 JSON。`

const formState = reactive({
  provider: PROVIDERS[0]?.value ?? 'gpt',
  apiKey: '',
  model: PROVIDERS[0]?.defaultModel ?? '',
  systemPrompt: defaultSystemPrompt,
  requirement: defaultRequirement,
  compact: false,
})

const generating = ref(false)
const previewVisible = ref(false)
const schema = ref<Record<string, unknown> | null>(null)
const currentProvider = computed(() =>
  PROVIDERS.find((item) => item.value === formState.provider) ?? PROVIDERS[0],
)

watch(
  () => formState.provider,
  (next, prev) => {
    const matched = PROVIDERS.find((item) => item.value === next)
    if (!matched)
      return

    if (!formState.model || prev !== next)
      formState.model = matched.defaultModel
  },
  { immediate: true },
)

const formattedJson = computed(() => {
  if (!schema.value)
    return '// 等待生成...\n'

  try {
    return JSON.stringify(schema.value, null, formState.compact ? 0 : 2)
  } catch (error) {
    return `// 无法格式化返回数据: ${String(error)}`
  }
})

const canPreview = computed(() => Boolean(schema.value))

const getPayload = (): GeneratePayload => ({
  provider: formState.provider as ProviderKey,
  model: formState.model,
  apiKey: formState.apiKey,
  systemPrompt: formState.systemPrompt,
  requirement: formState.requirement,
  compact: formState.compact,
})

const handleGenerate = async () => {
  if (!formState.requirement.trim()) {
    ElMessage.warning('请先输入想要生成的表单需求')
    return
  }

  if (!formState.apiKey.trim()) {
    ElMessage.warning('请填写对应模型的 API Key')
    return
  }

  generating.value = true
  try {
    const response = await $fetch<{ schema: unknown }>('/api/generate', {
      method: 'POST',
      body: getPayload(),
    })

    schema.value = normalizeSchema(response.schema)
    ElMessage.success('生成成功，右侧已展示 JSON 结果')
  } catch (error) {
    console.error(error)
    ElMessage.error('生成失败，请稍后重试或检查模型配置')
  } finally {
    generating.value = false
  }
}

const handleCopy = async () => {
  if (!schema.value) {
    ElMessage.warning('暂无可复制的内容')
    return
  }

  try {
    await navigator.clipboard.writeText(formattedJson.value)
    ElMessage.success('JSON 已复制至剪贴板')
  } catch (error) {
    console.error(error)
    ElMessage.error('复制失败，请检查浏览器权限')
  }
}

const handlePreview = () => {
  if (!schema.value) {
    ElMessage.warning('请先生成表单 JSON')
    return
  }

  previewVisible.value = true
}

function normalizeSchema(source: unknown): Record<string, unknown> | null {
  if (!source)
    return null

  if (typeof source === 'string') {
    try {
      const parsed = JSON.parse(source)
      return normalizeSchema(parsed)
    } catch (error) {
      console.error('无法解析字符串 schema', error)
      return null
    }
  }

  if (typeof source === 'object')
    return source as Record<string, unknown>

  return null
}
</script>

<template>
  <div class="page-container">
    <header class="hero">
      <div class="hero__content">
        <h1>AI 表单生成器</h1>
        <p>连接主流大模型，表达你的业务需求，自动输出 Element Plus 可用的表单 JSON。</p>
      </div>
    </header>

    <main class="workspace">
      <section class="workspace__panel workspace__panel--left">
        <div class="card">
          <h2>模型配置</h2>
          <el-form label-position="top">
            <el-form-item label="模型选择">
              <el-select v-model="formState.provider" placeholder="请选择模型供应商">
                <el-option
                  v-for="item in PROVIDERS"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>

            <el-form-item label="具体模型">
              <el-input
                v-model="formState.model"
                placeholder="如：gpt-4o-mini、gemini-1.5-flash 等"
                clearable
              />
            </el-form-item>

            <el-form-item label="API Key">
              <el-input
                v-model="formState.apiKey"
                placeholder="请输入模型对应的 API Key"
                type="password"
                show-password
                clearable
              />
              <small class="helper-text">
                建议在安全的代理服务端调用模型。文档：
                <a :href="currentProvider.doc" target="_blank" rel="noopener">{{ currentProvider.label }}</a>
              </small>
            </el-form-item>

            <el-form-item label="系统提示词">
              <el-input
                v-model="formState.systemPrompt"
                :autosize="{ minRows: 5, maxRows: 10 }"
                type="textarea"
                placeholder="描述生成规范 / 输出格式"
              />
            </el-form-item>

            <el-form-item label="需求描述">
              <el-input
                v-model="formState.requirement"
                :autosize="{ minRows: 6, maxRows: 12 }"
                type="textarea"
                placeholder="描述你需要的表单结构、字段、交互逻辑..."
              />
            </el-form-item>

            <el-form-item label="紧凑模式">
              <el-switch v-model="formState.compact" active-text="紧凑 JSON" inactive-text="美化 JSON" />
            </el-form-item>

            <el-form-item>
              <el-button class="generate-button" type="primary" :loading="generating" @click="handleGenerate">
                生成表单 JSON
              </el-button>
            </el-form-item>
          </el-form>
        </div>
      </section>

      <section class="workspace__panel workspace__panel--right">
        <div class="workspace__toolbox">
          <div class="toolbox__left">
            <h2>AI 返回结果</h2>
            <p>展示原始 JSON，可用于复制或预览。</p>
          </div>
          <el-space wrap>
            <el-tooltip content="复制 JSON 内容" placement="bottom">
              <el-button type="primary" :icon="CopyDocument" plain @click="handleCopy">复制 JSON</el-button>
            </el-tooltip>
            <el-tooltip content="预览渲染效果" placement="bottom">
              <el-button type="success" :icon="View" :disabled="!canPreview" @click="handlePreview">
                预览
              </el-button>
            </el-tooltip>
          </el-space>
        </div>

        <div class="workspace__result">
          <el-skeleton v-if="generating" animated :rows="10" />
          <pre v-else>{{ formattedJson }}</pre>
        </div>
      </section>
    </main>

    <el-dialog v-model="previewVisible" title="表单预览" width="720px" top="5vh">
      <template #default>
        <Render :schema="schema" />
      </template>
      <template #footer>
        <el-button @click="previewVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.page-container {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #eff6ff 0%, #ffffff 100%);
}

.hero {
  padding: 48px 0 32px;
}

.hero__content {
  max-width: 960px;
  margin: 0 auto;
  padding: 0 24px;
  text-align: center;
  color: #0f172a;
}

.hero h1 {
  margin: 0;
  font-size: 40px;
  font-weight: 700;
}

.hero p {
  margin-top: 12px;
  font-size: 16px;
  color: #475569;
}

.workspace {
  flex: 1;
  display: grid;
  grid-template-columns: 360px 1fr;
  gap: 24px;
  max-width: 1200px;
  width: 100%;
  margin: 0 auto 40px;
  padding: 0 24px 64px;
}

.workspace__panel {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.card {
  background: #ffffff;
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 24px 60px rgba(15, 79, 177, 0.08);
  border: 1px solid rgba(59, 130, 246, 0.12);
}

.card h2 {
  margin: 0 0 16px;
  font-size: 20px;
  color: #2563eb;
}

.workspace__toolbox {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px;
  background: #f8fbff;
  border-radius: 16px;
  border: 1px solid rgba(59, 130, 246, 0.18);
}

.toolbox__left h2 {
  margin: 0;
  font-size: 18px;
  color: #1d4ed8;
}

.toolbox__left p {
  margin: 6px 0 0;
  color: #64748b;
  font-size: 13px;
}

.workspace__result {
  flex: 1;
  background: #0b1629;
  color: #e2e8f0;
  border-radius: 18px;
  padding: 24px;
  overflow: auto;
  box-shadow: inset 0 0 0 1px rgba(59, 130, 246, 0.25);
}

.workspace__result pre {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
}

.generate-button {
  width: 100%;
}

@media (max-width: 1100px) {
  .workspace {
    grid-template-columns: 1fr;
  }

  .workspace__panel--left {
    order: 2;
  }

  .workspace__panel--right {
    order: 1;
  }
}

.helper-text {
  display: block;
  margin-top: 6px;
  color: #64748b;
  font-size: 12px;
}

.helper-text a {
  color: #2563eb;
  text-decoration: none;
}

.helper-text a:hover {
  text-decoration: underline;
}
</style>
