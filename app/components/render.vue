<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Component } from 'vue'
import {
  ElCheckbox,
  ElCheckboxGroup,
  ElDatePicker,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElOption,
  ElRadio,
  ElRadioGroup,
  ElSelect,
  ElSwitch,
  ElTimePicker,
  ElUpload,
} from 'element-plus'

type BaseWidget =
  | 'input'
  | 'select'
  | 'switch'
  | 'checkbox'
  | 'radio'
  | 'upload'
  | 'number'
  | 'date'
  | 'time'

interface FormItemOption {
  label: string
  value: string | number | boolean
  children?: FormItemOption[]
}

interface FormItemSchema {
  id: number | string
  type: BaseWidget | string
  label: string
  field: string
  defaultValue?: unknown
  componentProps?: Record<string, unknown>
  style?: Record<string, unknown>
  rules?: Record<string, unknown>[]
  options?: FormItemOption[]
}

interface FormSchema {
  formProps?: Record<string, unknown>
  formItems: FormItemSchema[]
}

const widgetTypeMap: Record<string, Component> = {
  input: ElInput,
  textarea: ElInput,
  select: ElSelect,
  checkbox: ElCheckboxGroup,
  radio: ElRadioGroup,
  switch: ElSwitch,
  upload: ElUpload,
  number: ElInputNumber,
  date: ElDatePicker,
  time: ElTimePicker,
}

const props = withDefaults(
  defineProps<{
    schema?: FormSchema | null
  }>(),
  {
    schema: undefined,
  },
)

const formRef = ref<InstanceType<typeof ElForm> | null>(null)
const form = ref<Record<string, unknown>>({})

const effectiveSchema = computed<FormSchema>(() => {
  if (props.schema && Array.isArray(props.schema.formItems) && props.schema.formItems.length > 0)
    return props.schema

  return {
    formProps: {
      labelWidth: '120px',
      labelPosition: 'top',
    },
    formItems: [
      {
        id: 'sample-name',
        type: 'input',
        label: '用户名',
        field: 'username',
        defaultValue: '',
        componentProps: {
          placeholder: '请输入用户名',
          clearable: true,
        },
      },
      {
        id: 'sample-email',
        type: 'input',
        label: '邮箱',
        field: 'email',
        defaultValue: '',
        componentProps: {
          placeholder: '请输入邮箱',
          clearable: true,
          type: 'email',
        },
        rules: [
          {
            required: true,
            message: '邮箱为必填项',
            trigger: 'blur',
          },
        ],
      },
      {
        id: 'sample-newsletter',
        type: 'switch',
        label: '订阅资讯',
        field: 'subscribe',
        defaultValue: true,
        componentProps: {
          activeText: '订阅',
          inactiveText: '取消订阅',
        },
      },
    ],
  }
})

watch(
  () => effectiveSchema.value,
  (schema) => {
    const defaults = schema.formItems.reduce<Record<string, unknown>>((record, item) => {
      record[item.field] = item.defaultValue ?? null
      return record
    }, {})

    form.value = defaults
  },
  { immediate: true, deep: true },
)

defineExpose({
  validate: () => formRef.value?.validate(),
  resetFields: () => formRef.value?.resetFields(),
})
</script>

<template>
  <div class="form-render">
    <el-form ref="formRef" :model="form" v-bind="effectiveSchema.formProps">
      <template v-for="item in effectiveSchema.formItems" :key="item.id">
        <el-form-item :label="item.label" :prop="item.field" :rules="item.rules" :style="item.style">
          <template v-if="item.type === 'select'">
            <el-select v-model="form[item.field]" v-bind="item.componentProps">
              <el-option
                v-for="option in item.options ?? []"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </template>

          <template v-else-if="item.type === 'checkbox'">
            <el-checkbox-group v-model="form[item.field]" v-bind="item.componentProps">
              <el-checkbox
                v-for="option in item.options ?? []"
                :key="option.value"
                :label="option.value"
              >{{ option.label }}</el-checkbox>
            </el-checkbox-group>
          </template>

          <template v-else-if="item.type === 'radio'">
            <el-radio-group v-model="form[item.field]" v-bind="item.componentProps">
              <el-radio
                v-for="option in item.options ?? []"
                :key="option.value"
                :label="option.value"
              >{{ option.label }}</el-radio>
            </el-radio-group>
          </template>

          <component
            v-else
            :is="widgetTypeMap[item.type] ?? widgetTypeMap.input"
            v-model="form[item.field]"
            v-bind="item.componentProps"
          />
        </el-form-item>
      </template>
    </el-form>
  </div>
</template>

<style scoped>
.form-render {
  width: 100%;
}

.form-render :deep(.el-form-item) {
  margin-bottom: 20px;
}
</style>
