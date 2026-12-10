import { useCallback, useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import type { ApiProfile, BatchPromptMode, TaskParams } from '../../types'
import { stopBatchPrompts, useStore } from '../../store'
import { DEFAULT_BATCH_PROMPT_CONCURRENCY } from '../../lib/batchPrompts'
import { displayParameterValue } from '../../lib/paramDisplay'
import { isTauri } from '../../lib/platform'
import { getImageParameterPatch, supportsResponsesApi, type resolveImageSpec } from '../../domain/image'
import type { ApiProfileModelGroup } from '../../providers/profileConfig'
import { useHintTooltip } from '../../hooks/useHintTooltip'
import { dismissAllTooltips } from '../../lib/tooltipDismiss'
import { BoundedNumberInput } from '../BoundedNumberInput'
import Select, { type SelectOption } from '../Select'
import { Switch } from '../Switch'
import ModelPicker from './ModelPicker'
import ButtonTooltip from './buttonTooltip'
import ParamPopoverChip, { CHIP_BASE_CLASS, CHIP_IDLE_CLASS } from './paramPopoverChip'
import NumberParamInput, { useNumberParam } from './NumberParamInput'

const CHIP_CLASS = `${CHIP_BASE_CLASS} ${CHIP_IDLE_CLASS}`
const CHIP_DISABLED_CLASS = 'h-8 px-3.5 rounded-full bg-fill-subtle opacity-50 cursor-not-allowed text-xs text-fg-body'
// 与下拉框同高，开关行和下拉框行的间距保持一致
const ROW_CLASS = 'relative flex min-h-[30px] items-center justify-between gap-3'
const ROW_LABEL_CLASS = 'text-fg-muted'
const CONTROL_DISABLED_CLASS = 'px-3 py-1.5 rounded-xl border border-transparent bg-fill opacity-50 cursor-not-allowed text-xs transition-all duration-200'

const SELECT_CLASS = 'px-3 py-1.5 rounded-xl border border-transparent bg-fill hover:bg-fill-hover text-xs transition-all duration-200'

function displayOptions(options: SelectOption[] = []) {
  return options.map((option) => ({ ...option, label: displayParameterValue(option.label) }))
}

function HintBox({
  hint,
  className,
  focusable = false,
  clickToShow = true,
  children,
}: {
  hint?: string
  className: string
  focusable?: boolean
  clickToShow?: boolean
  children: ReactNode | ((onMenuOpenChange: (open: boolean) => void) => ReactNode)
}) {
  const tooltip = useHintTooltip({ enabled: () => Boolean(hint) })
  const onMenuOpenChange = useCallback((open: boolean) => {
    if (open) tooltip.hide()
  }, [tooltip.hide])
  useEffect(() => {
    if (!hint) tooltip.hide()
  }, [hint, tooltip.hide])
  const content = typeof children === 'function' ? children(onMenuOpenChange) : children
  if (!hint) return <div className={className}>{content}</div>
  return (
    <div
      className={className}
      onMouseEnter={tooltip.show}
      onMouseLeave={tooltip.hide}
      onTouchStart={tooltip.startTouch}
      onTouchEnd={tooltip.clearTimer}
      onTouchCancel={tooltip.hide}
      onClick={clickToShow ? tooltip.show : undefined}
      onFocus={focusable ? tooltip.show : undefined}
      onBlur={focusable ? tooltip.hide : undefined}
      tabIndex={focusable ? 0 : undefined}
    >
      {content}
      <ButtonTooltip visible={tooltip.visible} text={hint} />
    </div>
  )
}

function ParameterSelect({ disabledReason, ...props }: ComponentProps<typeof Select> & { disabledReason?: string }) {
  return (
    <HintBox hint={disabledReason} focusable={Boolean(disabledReason)} clickToShow={Boolean(disabledReason)} className="relative max-sm:flex-auto sm:shrink-0">
      <Select {...props} disabled={Boolean(disabledReason)} className={disabledReason ? CHIP_DISABLED_CLASS : CHIP_CLASS} />
    </HintBox>
  )
}

function ImageSearchToggle({ label, hint: hintText, checked, reason, onToggle }: { label: string; hint: string; checked: boolean; reason?: string; onToggle: () => void }) {
  return (
    <HintBox hint={reason ?? hintText} focusable={Boolean(reason)} clickToShow={Boolean(reason)} className={ROW_CLASS}>
      <span className={ROW_LABEL_CLASS}>{label}</span>
      <Switch label={label} checked={checked} disabled={Boolean(reason)} onChange={() => onToggle()} />
    </HintBox>
  )
}

function FrameInput({ label, field, spec }: {
  label: string
  field: 'frame_count' | 'frame_duration_ms'
  spec: ReturnType<typeof resolveImageSpec>
}) {
  const param = useNumberParam(spec, field)
  const [focused, setFocused] = useState(false)
  const reason = param.input.trim() ? param.reason : undefined
  return (
    <>
      <NumberParamInput
        param={param}
        label={label}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        blurOnEnter
        className="input-field w-28 px-3 py-1.5 text-xs transition-all duration-200"
      />
      <ButtonTooltip visible={focused && Boolean(reason)} text={reason} />
    </>
  )
}

interface Props {
  spec: ReturnType<typeof resolveImageSpec>
  activeProfile: ApiProfile
  modelGroups: ApiProfileModelGroup[]
  getModelUnsupportedReason?: (profileId: string, model: string) => string | null
  canSwitchProfile: boolean
  onModelChange: (profileId: string, model: string) => void
  onOpenSettings: () => void
  autoSizeReason?: string
  onOpenSizePicker: () => void
  showBatch: boolean
  batchEnabled: boolean
  batchPromptCount: number
}

export default function InputParamsPanel({
  spec, activeProfile, modelGroups, getModelUnsupportedReason, canSwitchProfile, onModelChange, onOpenSettings,
  autoSizeReason, onOpenSizePicker, showBatch, batchEnabled, batchPromptCount,
}: Props) {
  const params = spec.params
  const parameterControls = spec.controls
  const valueReason = spec.output.valueReason
  const setParams = useStore((s) => s.setParams)
  const agentAutoImageCount = useStore((s) => s.appMode === 'agent')
  const batchMode = useStore((s) => s.settings.batchPromptMode)
  const batchConcurrencyLimited = useStore((s) => s.settings.batchPromptConcurrencyLimited)
  const batchConcurrency = useStore((s) => s.settings.batchPromptConcurrency)
  const batchProgress = useStore((s) => s.batchProgress)
  const onBatchChange = useStore((s) => s.setSettings)

  const count = useNumberParam(spec, 'n', agentAutoImageCount)
  const compression = useNumberParam(spec, 'output_compression')
  const compressionReason = compression.control.disabledReason ?? compression.reason
    ?? (compression.control.allowedValues ? `معدل الضغط الاختياري ${compression.control.allowedValues.join('、')}` : undefined)
  const streamConcurrentByN = !agentAutoImageCount && supportsResponsesApi(activeProfile.provider) && activeProfile.streamImages === true
    && Number(count.input) > 1 && spec.output.canSplit
  const nLimitHintText = count.control.disabledReason ?? count.reason
    ?? (count.control.allowedValues ? `كمية الطلب الاختيارية هي ${count.control.allowedValues.join('、')}`
      : `الحد الأقصى لعدد الطلبات هو ${count.control.max ?? spec.output.limit}`)
  const hasCountHint = Boolean(count.control.disabledReason || count.control.allowedValues)
  const nLimitHint = useHintTooltip({ autoHideMs: 2000 })
  const streamConcurrentHint = useHintTooltip({ enabled: () => streamConcurrentByN })
  const compressionHint = useHintTooltip()

  // 折叠时也展示弹层内每一项的当前值，不支持的参数不显示
  const thinkingReason = parameterControls.thinking_level.disabledReason
  const complexityReason = parameterControls.complexity.disabledReason
  const qualityDisabled = Boolean(parameterControls.quality.disabledReason)
  const formatDisabled = Boolean(parameterControls.output_format.disabledReason)
  const moderationDisabled = Boolean(parameterControls.moderation.disabledReason)
  const safetyToleranceDisabled = Boolean(parameterControls.safety_tolerance.disabledReason)
  const safetyToleranceValue = params.safety_tolerance ?? '4'
  const safetyToleranceHintText = parameterControls.safety_tolerance.disabledReason ?? parameterControls.safety_tolerance.hint
  const sizeHintText = parameterControls.size.disabledReason ?? autoSizeReason
    ?? (activeProfile.codexCli ? 'Codex CLI لا يدعم معلمات الحجم، والإعدادات هنا تعتمد فقط على هندسة الأوصاف النصية' : undefined)
  const thinkingValue = params.thinking_level ?? 'auto'
  const background = params.background ?? 'auto'
  const backgroundHintText = parameterControls.background.disabledReason ?? parameterControls.background.hint
  const backgroundProps = {
    value: background,
    disabled: Boolean(parameterControls.background.disabledReason),
    options: parameterControls.background.options ?? [],
    onChange: (val: string) => setParams(getImageParameterPatch(params, { background: val as TaskParams['background'] })),
  }
  const transparentControl = parameterControls.transparent_output
  const transparentHintText = transparentControl.disabledReason ?? transparentControl.hint
  const transparentProps = {
    value: String(params.transparent_output),
    onChange: (value: string) => setParams({ transparent_output: value === 'true' }),
    options: transparentControl.options ?? [],
    disabled: Boolean(transparentControl.disabledReason),
  }
  const inlineFormat = spec.output.family === 'seedream'
  const inlineTransparent = spec.output.family === 'grok'
  const more = {
    thinking: parameterControls.thinking_level.visible,
    googleSearch: parameterControls.google_search.visible,
    imageSearch: parameterControls.image_search.visible,
    transparent: !inlineTransparent && transparentControl.visible,
    complexity: parameterControls.complexity.visible,
    format: !inlineFormat && parameterControls.output_format.visible,
    frameCount: parameterControls.frame_count.visible,
    frameDuration: parameterControls.frame_duration_ms.visible,
    background: !inlineFormat && parameterControls.background.visible,
    compression: parameterControls.output_compression.visible,
    moderation: parameterControls.moderation.visible,
    safetyTolerance: parameterControls.safety_tolerance.visible,
  }
  const moreSummary = [
    more.thinking && !thinkingReason && `مستوى التفكير ${displayParameterValue(thinkingValue)}`,
    more.googleSearch && params.google_search && !parameterControls.google_search.disabledReason && 'Google Search',
    more.imageSearch && params.image_search && !parameterControls.image_search.disabledReason && 'Image Search',
    more.transparent && `شفاف ${Boolean(params.transparent_output)}`,
    more.complexity && !complexityReason && `التعقيد ${displayParameterValue(params.complexity)}`,
    more.format && params.output_format.toUpperCase(),
    more.frameCount && `إطار ${params.frame_count}`,
    more.background && !parameterControls.background.disabledReason && `الخلفية ${backgroundProps.options.find((option) => option.value === background)?.label ?? 'تلقائي'}`,
    more.compression && !parameterControls.output_compression.disabledReason && `ضغط ${compression.input || 'افتراضي'}`,
    more.moderation && !moderationDisabled && `مراجعة ${displayParameterValue(params.moderation)}`,
    more.safetyTolerance && !safetyToleranceDisabled && `مستوى التساهل في فلترة المحتوى ${safetyToleranceValue}`,
  ].filter(Boolean).join(' · ')
  const prefix = (text: string) => <span className="me-1.5 text-fg-faint">{text}</span>

  const batchSummary = batchProgress
    ? `${batchProgress.finished}/${batchProgress.total}`
    : batchEnabled ? `عناصر ${batchPromptCount}` : undefined

  return (
    <div className="flex flex-1 flex-wrap items-center gap-2 min-w-0 text-xs">
      <div className="min-w-0 max-w-full max-sm:flex-auto">
        <ModelPicker
          value={activeProfile.model}
          groups={modelGroups}
          activeProfileId={activeProfile.id}
          canSwitchProfile={canSwitchProfile}
          getUnsupportedReason={getModelUnsupportedReason}
          onChange={onModelChange}
          onOpenSettings={onOpenSettings}
        />
      </div>
      {spec.sizePolicy.mode === 'aspect-ratio' && (
        <>
          <ParameterSelect
            value={params.aspect_ratio ?? 'auto'}
            onChange={(value) => setParams({ aspect_ratio: String(value) })}
            options={displayOptions(parameterControls.aspect_ratio.options)}
            disabledReason={parameterControls.aspect_ratio.disabledReason}
            prefix={prefix('النسبة')}
            menuClassName="min-w-max"
          />
          <ParameterSelect
            value={params.resolution ?? 'auto'}
            onChange={(value) => setParams({ resolution: String(value) })}
            options={displayOptions(parameterControls.resolution.options)}
            disabledReason={parameterControls.resolution.disabledReason}
            prefix={prefix('الدقة')}
            menuClassName="min-w-max"
          />
        </>
      )}
      {spec.sizePolicy.mode !== 'aspect-ratio' && (
        <HintBox hint={sizeHintText} className="relative max-sm:flex-auto sm:shrink-0">
          <button
            type="button"
            onClick={() => {
              dismissAllTooltips()
              onOpenSizePicker()
            }}
            disabled={Boolean(parameterControls.size.disabledReason)}
            className={`flex w-full items-center ${parameterControls.size.disabledReason ? CHIP_DISABLED_CLASS : CHIP_CLASS}`}
          >
            {prefix('الأبعاد')}
            <span className="font-mono">{displayParameterValue(params.size)}</span>
          </button>
        </HintBox>
      )}
      {parameterControls.quality.visible && (
        <HintBox hint={parameterControls.quality.disabledReason} className="relative max-sm:flex-auto sm:shrink-0">
          <Select
            value={params.quality}
            onChange={(value) => setParams({ quality: value as TaskParams['quality'] })}
            options={displayOptions(parameterControls.quality.options)}
            disabled={qualityDisabled}
            prefix={prefix('الجودة')}
            menuClassName="min-w-max"
            className={qualityDisabled ? CHIP_DISABLED_CLASS : CHIP_CLASS}
          />
        </HintBox>
      )}
      <label
        className={`relative flex items-center max-sm:flex-auto sm:shrink-0 ${parameterControls.n.disabledReason ? CHIP_DISABLED_CLASS : `${CHIP_CLASS} cursor-text`}`}
        onMouseEnter={() => {
          if (hasCountHint) nLimitHint.show()
          streamConcurrentHint.show()
        }}
        onMouseLeave={() => {
          nLimitHint.hide()
          streamConcurrentHint.hide()
        }}
        onTouchStart={() => {
          if (hasCountHint) nLimitHint.startTouch()
          streamConcurrentHint.startTouch()
        }}
        onTouchEnd={() => {
          nLimitHint.clearTimer()
          streamConcurrentHint.clearTimer()
        }}
        onTouchCancel={() => {
          nLimitHint.clearTimer()
          nLimitHint.hide()
          streamConcurrentHint.hide()
        }}
        onClick={() => {
          if (hasCountHint) nLimitHint.show()
          streamConcurrentHint.show()
        }}
      >
        {prefix('العدد')}
        <NumberParamInput
          param={count}
          fitWidth
          onEdit={(invalid) => invalid ? nLimitHint.show() : nLimitHint.hide()}
          onFocus={() => { if (hasCountHint) nLimitHint.show() }}
          onBlur={nLimitHint.hide}
          onLimit={nLimitHint.show}
          className="bg-transparent text-xs focus:outline-none disabled:cursor-not-allowed [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <ButtonTooltip visible={nLimitHint.visible} text={nLimitHintText} />
        <ButtonTooltip visible={streamConcurrentByN && streamConcurrentHint.visible && !nLimitHint.visible} text="عندما يكون الرقم أكبر من 1، سيتم تقسيم إنشاء الرسوم البيانية المتعددة إلى رسوم بيانية مفردة متزامنة." />
      </label>

      {inlineFormat && parameterControls.output_format.visible && (
        <ParameterSelect
          value={params.output_format}
          disabledReason={parameterControls.output_format.disabledReason}
          onChange={(val) => setParams(getImageParameterPatch(params, { output_format: val as TaskParams['output_format'] }))}
          options={displayOptions(parameterControls.output_format.options)}
          prefix={prefix('الصيغة')}
        />
      )}
      {inlineFormat && parameterControls.background.visible && (
        <HintBox hint={backgroundHintText} className="relative max-sm:flex-auto sm:shrink-0">
          {(onOpenChange) => (
            <Select {...backgroundProps} onOpenChange={onOpenChange} prefix={prefix('الخلفية')} className={backgroundProps.disabled ? CHIP_DISABLED_CLASS : CHIP_CLASS} />
          )}
        </HintBox>
      )}
      {parameterControls.watermark.visible && (
        <ParameterSelect
          value={String(params.watermark ?? false)}
          onChange={(val) => setParams({ watermark: val === 'true' })}
          options={displayOptions(parameterControls.watermark.options)}
          disabledReason={parameterControls.watermark.disabledReason}
          prefix={prefix('علامة مائية')}
        />
      )}
      {inlineTransparent && transparentControl.visible && (
        <HintBox hint={transparentHintText} className="relative max-sm:flex-auto sm:shrink-0">
          {(onOpenChange) => (
            <Select {...transparentProps} onOpenChange={onOpenChange} prefix={prefix('خلفية شفافة')} menuClassName="min-w-max" className={transparentProps.disabled ? CHIP_DISABLED_CLASS : CHIP_CLASS} />
          )}
        </HintBox>
      )}
      {Object.values(more).some(Boolean) && (
        // 按 5rem 参与换行判断，再伸展到摘要全宽：空间不足时先截断摘要，连 5rem 都放不下才换行
        <ParamPopoverChip label="المزيد" summary={moreSummary} className="sm:basis-20 sm:grow sm:max-w-max">
          {more.thinking && (
            <HintBox hint={thinkingReason} className={ROW_CLASS}>
              <span className={ROW_LABEL_CLASS}>مستوى التفكير</span>
              <div className="w-28">
                <Select
                  value={thinkingValue}
                  onChange={(value) => setParams({ thinking_level: value as TaskParams['thinking_level'] })}
                  options={displayOptions(parameterControls.thinking_level.options)}
                  disabled={Boolean(thinkingReason)}
                  className={thinkingReason ? CONTROL_DISABLED_CLASS : SELECT_CLASS}
                />
              </div>
            </HintBox>
          )}
          {more.googleSearch && (
            <ImageSearchToggle
              label="Google Search"
              hint="ابحث في معلومات الويب لتوفير مرجع لإنشاء الصور"
              checked={Boolean(params.google_search)}
              reason={parameterControls.google_search.disabledReason ?? valueReason('google_search', !params.google_search)}
              onToggle={() => setParams({ google_search: !params.google_search })}
            />
          )}
          {more.imageSearch && (
            <ImageSearchToggle
              label="Image Search"
              hint="ابحث في صور الويب لتوفير مرجع مرئي لإنشاء الصور"
              checked={Boolean(params.image_search)}
              reason={parameterControls.image_search.disabledReason ?? valueReason('image_search', !params.image_search)}
              onToggle={() => setParams({ image_search: !params.image_search })}
            />
          )}
          {more.transparent && (
            <HintBox hint={transparentHintText} className={ROW_CLASS}>
              {(onOpenChange) => (
                <>
                  <span className={ROW_LABEL_CLASS}>خلفية شفافة</span>
                  <div className="w-28">
                    <Select {...transparentProps} onOpenChange={onOpenChange} className={transparentProps.disabled ? CONTROL_DISABLED_CLASS : SELECT_CLASS} />
                  </div>
                </>
              )}
            </HintBox>
          )}
          {more.complexity && (
            <HintBox hint={complexityReason} className={ROW_CLASS}>
              <span className={ROW_LABEL_CLASS}>درجة التعقيد</span>
              <div className="w-28">
                <Select
                  value={complexityReason ? 'auto' : params.complexity}
                  onChange={(val) => {
                    if (!complexityReason) setParams({ complexity: val as TaskParams['complexity'] })
                  }}
                  options={displayOptions(parameterControls.complexity.options)}
                  disabled={Boolean(complexityReason)}
                  className={complexityReason ? CONTROL_DISABLED_CLASS : SELECT_CLASS}
                />
              </div>
            </HintBox>
          )}
          {more.format && (
            <HintBox hint={parameterControls.output_format.disabledReason} className={ROW_CLASS}>
              <span className={ROW_LABEL_CLASS}>الصيغة</span>
              <div className="w-28">
                <Select
                  value={params.output_format}
                  onChange={(val) => {
                    if (formatDisabled) return
                    setParams(getImageParameterPatch(params, { output_format: val as TaskParams['output_format'] }))
                  }}
                  options={displayOptions(parameterControls.output_format.options)}
                  disabled={formatDisabled}
                  className={formatDisabled ? CONTROL_DISABLED_CLASS : SELECT_CLASS}
                />
              </div>
            </HintBox>
          )}
          {more.frameCount && (
            <div className={ROW_CLASS}>
              <span className={ROW_LABEL_CLASS}>عدد الإطارات</span>
              <FrameInput label="عدد الإطارات" field="frame_count" spec={spec} />
            </div>
          )}
          {more.frameDuration && (
            <div className={ROW_CLASS}>
              <span className={ROW_LABEL_CLASS}>مدة الإطار (مللي ثانية)</span>
              <FrameInput label="مدة الإطار (مللي ثانية)" field="frame_duration_ms" spec={spec} />
            </div>
          )}
          {more.background && (
            <HintBox hint={backgroundHintText} className={ROW_CLASS}>
              {(onOpenChange) => (
                <>
                  <span className={ROW_LABEL_CLASS}>الخلفية</span>
                  <div className="w-28">
                    <Select {...backgroundProps} onOpenChange={onOpenChange} className={backgroundProps.disabled ? CONTROL_DISABLED_CLASS : SELECT_CLASS} />
                  </div>
                </>
              )}
            </HintBox>
          )}
          {more.compression && (
            <div
              className={ROW_CLASS}
              onMouseEnter={compressionHint.show}
              onMouseLeave={(e) => {
                if (!e.currentTarget.contains(document.activeElement)) compressionHint.hide()
              }}
              onTouchStart={compressionHint.startTouch}
              onTouchEnd={compressionHint.clearTimer}
              onTouchCancel={compressionHint.hide}
              onClick={compressionHint.show}
            >
              <span className={ROW_LABEL_CLASS}>معدل الضغط</span>
              <NumberParamInput
                label="معدل الضغط"
                param={compression}
                onFocus={compressionHint.show}
                onEdit={compressionHint.show}
                onBlur={compressionHint.hide}
                placeholder={parameterControls.output_compression.min !== undefined ? `${parameterControls.output_compression.min}-${parameterControls.output_compression.max}` : undefined}
                className={`input-field w-28 px-3 py-1.5 text-xs transition-all duration-200 ${
                  parameterControls.output_compression.disabledReason
                    ? 'bg-fill-subtle opacity-50 cursor-not-allowed'
                    : ''
                  }`}
              />
              <ButtonTooltip
                visible={compressionHint.visible && Boolean(compressionReason)}
                text={compressionReason}
              />
            </div>
          )}
          {more.moderation && (
            <HintBox hint={parameterControls.moderation.disabledReason} className={ROW_CLASS}>
              <span className={ROW_LABEL_CLASS}>مراجعة المحتوى</span>
              <div className="w-28">
                <Select
                  value={moderationDisabled ? 'auto' : params.moderation}
                  onChange={(val) => {
                    if (!moderationDisabled) setParams({ moderation: val as TaskParams['moderation'] })
                  }}
                  options={displayOptions(parameterControls.moderation.options)}
                  disabled={moderationDisabled}
                  className={moderationDisabled ? CONTROL_DISABLED_CLASS : SELECT_CLASS}
                />
              </div>
            </HintBox>
          )}
          {more.safetyTolerance && (
            <HintBox hint={safetyToleranceHintText} focusable={safetyToleranceDisabled} clickToShow={safetyToleranceDisabled} className={ROW_CLASS}>
              {(onOpenChange) => (
                <>
                  <span className={ROW_LABEL_CLASS}>مستوى التساهل في فلترة المحتوى</span>
                  <div className="w-28">
                    <Select
                      value={safetyToleranceDisabled ? '4' : safetyToleranceValue}
                      onChange={(val) => {
                        if (!safetyToleranceDisabled) setParams({ safety_tolerance: val as TaskParams['safety_tolerance'] })
                      }}
                      onOpenChange={onOpenChange}
                      options={displayOptions(parameterControls.safety_tolerance.options)}
                      disabled={safetyToleranceDisabled}
                      className={safetyToleranceDisabled ? CONTROL_DISABLED_CLASS : SELECT_CLASS}
                    />
                  </div>
                </>
              )}
            </HintBox>
          )}
        </ParamPopoverChip>
      )}
      {showBatch && (
        <ParamPopoverChip label="دفعة" summary={batchSummary} active={batchEnabled || Boolean(batchProgress)} className="sm:shrink-0">
          <div className={ROW_CLASS}>
            <span className={ROW_LABEL_CLASS}>إرسال كلمات سريعة متعددة على دفعات</span>
            <Switch
              checked={batchEnabled}
              disabled={Boolean(batchProgress)}
              label="إرسال كلمات سريعة متعددة على دفعات"
              onChange={(checked) => onBatchChange({ batchPromptEnabled: checked })}
            />
          </div>
          {batchEnabled && (
            <>
              <div className={ROW_CLASS}>
                <span className={ROW_LABEL_CLASS}>طريقة التنفيذ</span>
                <div className="w-28">
                  <Select
                    value={batchMode}
                    onChange={(val) => onBatchChange({ batchPromptMode: val as BatchPromptMode })}
                    options={[
                      { label: 'بالتتابع', value: 'queue' },
                      { label: 'بالتوازي', value: 'concurrent' },
                    ]}
                    disabled={Boolean(batchProgress)}
                    className={batchProgress ? CONTROL_DISABLED_CLASS : SELECT_CLASS}
                  />
                </div>
              </div>
              {batchMode === 'concurrent' && (
                <div className={ROW_CLASS}>
                  <span className={ROW_LABEL_CLASS}>الحد من عدد التزامنات</span>
                  <Switch
                    checked={batchConcurrencyLimited}
                    disabled={Boolean(batchProgress)}
                    label="الحد من عدد التزامنات"
                    onChange={(checked) => onBatchChange({ batchPromptConcurrencyLimited: checked })}
                  />
                </div>
              )}
              {batchMode === 'concurrent' && batchConcurrencyLimited && (
                <div className={ROW_CLASS}>
                  <span className={ROW_LABEL_CLASS}>عدد التزامنات</span>
                  <BoundedNumberInput
                    label="عدد التزامنات"
                    value={batchConcurrency}
                    min={1}
                    disabled={Boolean(batchProgress)}
                    getWarning={(next) => next > DEFAULT_BATCH_PROMPT_CONCURRENCY
                      ? `إذا تجاوز عدد التزامنات ${DEFAULT_BATCH_PROMPT_CONCURRENCY}، فقد يتسبب ذلك في تجميد ${isTauri ? 'تطبيق سطح المكتب' : 'المتصفح'} أو تشغيل الحد الحالي لموفر الخدمة.`
                      : undefined}
                    onCommit={(value) => onBatchChange({ batchPromptConcurrency: value })}
                    className={`input-field w-28 px-3 py-1.5 text-xs transition-all duration-200 ${
                      batchProgress ? 'bg-fill-subtle opacity-50 cursor-not-allowed' : ''
                    }`}
                  />
                </div>
              )}
              {batchMode === 'concurrent' && !batchConcurrencyLimited && (
                <p className="rounded-lg bg-amber-500/[0.1] px-2.5 py-2 text-[11px] leading-relaxed text-amber-700 dark:bg-amber-500/[0.14] dark:text-amber-400/90">
                  إذا لم تحدّد عدد الطلبات المتزامنة، تُرسَل جميع الأوصاف معًا. قد يؤدي ذلك إلى بطء {isTauri ? 'تطبيق سطح المكتب' : 'المتصفح'} أو توقّفه، وقد يفرض مزوّد الخدمة قيودًا على الطلبات.
                </p>
              )}
              <p className="text-[11px] leading-relaxed text-fg-faint">
                افصل بين الأوصاف بسطرين فارغين. عدد الأوصاف حاليًا {batchPromptCount}. تنطبق الصور المرجعية والإعدادات على كل وصف.
              </p>
            </>
          )}
          {batchProgress && (
            <div className={ROW_CLASS}>
              <span className={ROW_LABEL_CLASS}>
                مكتمل {batchProgress.finished} / {batchProgress.total}
              </span>
              <button
                type="button"
                onClick={stopBatchPrompts}
                className="btn-danger-soft rounded-xl px-3 py-1.5 text-xs font-medium transition-colors"
              >
                وقف دفعة
              </button>
            </div>
          )}
        </ParamPopoverChip>
      )}
    </div>
  )
}
