import type { CustomProviderDefinition } from '../types'

export function serializeCustomProviderManifest({ id, template, ...manifest }: CustomProviderDefinition) {
  return JSON.stringify(manifest, null, 2)
}

export const DEFAULT_CUSTOM_PROVIDER_JSON = JSON.stringify({
  name: 'مزوّد مخصّص',
  submit: {
    path: 'images/generations',
    method: 'POST',
    contentType: 'json',
    body: {
      model: '$profile.model',
      prompt: '$prompt',
      size: '$params.size',
      quality: '$params.quality',
      output_format: '$params.output_format',
      moderation: '$params.moderation',
      output_compression: '$params.output_compression',
      n: '$params.n',
      background: '$params.background',
    },
    result: {
      imageUrlPaths: ['data.*.url'],
      b64JsonPaths: ['data.*.b64_json'],
    },
  },
  editSubmit: {
    path: 'images/edits',
    method: 'POST',
    contentType: 'multipart',
    body: {
      model: '$profile.model',
      prompt: '$prompt',
      size: '$params.size',
      quality: '$params.quality',
      output_format: '$params.output_format',
      moderation: '$params.moderation',
      output_compression: '$params.output_compression',
      n: '$params.n',
      background: '$params.background',
    },
    files: [
      { field: 'image[]', source: 'inputImages', array: true },
      { field: 'mask', source: 'mask' },
    ],
    result: {
      imageUrlPaths: ['data.*.url'],
      b64JsonPaths: ['data.*.b64_json'],
    },
  },
}, null, 2)

/** 自定义服务商 Manifest 的格式说明，“复制给 LLM”的提示词与随附 Skill 的 references/custom-provider.md 共用 */
export const CUSTOM_PROVIDER_MANIFEST_SPEC = `حقول المستوى الأعلى لكل عنصر: id، name، modelList، imageSize، capabilityRules، disabledParameterValues، submit، editSubmit، poll، modelOverrides.
id هو المعرف الفريد لموفر الخدمة، والذي تتم الإشارة إليه بواسطة provider في profiles. يرجى استخدام ID الذي يختلف عن مزود الخدمة المدمج. يوصى باستخدام تنسيق custom- {English short name}.
modelList عبارة عن تعيين قائمة نماذج اختيارية. توفر وثائق البائع قائمة النماذج عند ملء واجهة GET، على سبيل المثال {"path":"models","listPath":"data","idPath":"id"} . path مرتبط بـ API Base URL، والقواعد هي نفسها submit.path. يشير listPath إلى مصفوفة النموذج في الاستجابة، ويشير idPath إلى نموذج ID في كل عنصر، وكلاهما يدعم المسارات المنقطة. يتم حذف listPath عندما تكون الاستجابة نفسها عبارة عن صفيف، ويتم حذف idPath عندما تكون عناصر الصفيف عبارة عن سلاسل ID. بعد التكوين، تعرض صفحة الإعدادات "الحصول على قائمة النماذج"، ويمكن سحب CLI بواسطة profile fetch-models.
تملأ واجهة ترحيل المؤشر كلاً من nextCursorPath وcursorParam، مثل {"path":"models","listPath":"data","idPath":"id","nextCursorPath":"meta.next","cursorParam":"after"}. يقرأ التطبيق قيمة meta.next في الاستجابة كمعلمة after للطلب التالي حتى يكون المؤشر مفقودًا أو سلسلة فارغة أو null .
submit هو تكوين تقديم الصور من نص وهو مطلوب.
editSubmit هو تكوين الإرسال المستخدم عند استخدام الصور أو الأقنعة المرجعية. لا يزال submit مستخدمًا عند حذفه، لذلك عند مشاركة نفس الواجهة، يجب تعيين معلمات الصورة أو القناع المرجعي في submit في نفس الوقت.
poll هو تكوين استعلام مهمة غير متزامن وهو اختياري؛ لا تكتب poll للواجهة المتزامنة.
يسرد disabledParameterValues قيم المعلمات المعطلة، ويدعم output_format، quality، complexity، moderation. على سبيل المثال، يعني {"output_format":["svg"],"quality":["max"]} تعطيل إخراج SVG وجودة max.
يتم استخدام capabilityRules لقيود المجموعة. على سبيل المثال، [{"when":{"mode":"edit","resolution":"2K"},"params":{"n":{"max":1},"quality":{"allowed":["high"]}}}] يعني أن 2K يمكنه تحرير ما يصل إلى صورة واحدة، ويمكن تحديد الجودة فقط كـ high.
- يجب استيفاء كافة الشروط في when؛ يصبح ساري المفعول دائمًا عند حذف when. يمكن ملء الشرط بقيمة واحدة، أو مصفوفة من القيم المحددة، أو نطاق قيمة يتضمن min وmax (بما في ذلك نقاط النهاية). تستخدم الحقول أسماء معلمات الرسم البياني الأولية للتطبيق. mode هو generate أو edit، input_image_count هو عدد الصور المرجعية، n هو عدد الصور الناتجة، ويشير mask إلى ما إذا كان سيتم استخدام قناع.
- تحدد params الحقول المقيدة، منفصلة عن الحقول الشرطية لنفس القاعدة. املأ الحقل المعطل false؛ قائمة allowed وexcluded بالقيم المسموح بها أو المستبعدة، وmin وmax يحدان من نطاق القيمة، وعندما تكون required هي true، يجب أن يوفر التطبيق قيمة لهذه المعلمة. لا يزال يتم إرسال حقول الواجهة وفقًا لقالب الطلب وomitValues. يمكن ملء reason بالقواعد كمطالبة للواجهة وCLI.
- استخدم params.input_image_count.max لتعيين الحد الأعلى للصورة المرجعية، 0 يعني أن الصورة المرجعية غير مدعومة. عندما لا يتم تحديد حد أعلى، يتم استخدام القيمة الافتراضية للنموذج. يمكن لقالب التحرير تمرير صور مرجعية متعددة من خلال المصفوفات أو حقول الصور multipart. عند إرسال الصور حسب الفهرس، يتم دعم عدد الصور المعينة على التوالي بدءًا من 0 فقط.
- استخدم params.n.max لتعيين الحد الأعلى للإخراج الفردي (الحد الأقصى لصور 10). على سبيل المثال، {"when":{"output_format":"gif"},"params":{"input_image_count":{"max":1},"n":{"max":1}}} يعني أن GIF يمكنه استخدام صورة مرجعية واحدة على الأكثر وإنشاء صورة واحدة. يؤدي حذف when إلى تقييد جميع التنسيقات.
- يتم إرسال طلب واحد فقط عند الوصول إلى الحد الأعلى للرسم، بما في ذلك وضع التوافق Codex CLI. تدعم الواجهة تعيين $params.n عند إنشاء صور متعددة في المرة الواحدة، وإلا فسيتم إنشاء صورة واحدة فقط لكل طلب. عندما لا يكون عدد الصور الناتجة محدودًا، يمكن تقسيم واجهة Codex CLI أو SVG المتزامنة إلى طلبات صور فردية متعددة. أعد محاولة التقديم وفقًا للحد الأعلى. سوف يقوم CLI بالإبلاغ عن خطأ إذا تجاوزت الكمية المحددة بوضوح الحد الأقصى.
- عند تعطيل n، يتم إنشاء صورة واحدة فقط في كل مرة. عند تعطيل output_format، يتم استخدام التنسيق الثابت للواجهة. سيحذف قالب الطلب المتغيرات المقابلة، ولا يزال من الممكن مطابقة القواعد الأخرى بناءً على العدد أو التنسيق الفعلي. عندما يكون مستوى التفكير أو التعقيد مطلوبًا، يجب عليك تحديد مستوى معين. auto لهاتين المعلمتين يعني أنه تم حذف هذا الحقل.
- على سبيل المثال، {"when":{"output_format":["jpeg","webp"],"input_image_count":{"min":2}},"params":{"output_compression":{"required":true,"min":20,"max":80}}} يعني أنه عند استخدام صورتين مرجعيتين على الأقل وتحديد JPEG أو WebP، يكون معدل الضغط مطلوبًا ويمكن أن يكون عددًا صحيحًا من 20 إلى 80.
- تتقاطع قاعدة الضربة المتزامنة مع الحد البسيط. على سبيل المثال، تقوم قاعدة أخرى بتعيين الحد الأعلى لمعدل الضغط إلى 60. إذا تم الوصول إلى كلتا القاعدتين، فيمكن ملء 20 إلى 60. ولا يؤثر ترتيب القواعد على القيم المتاحة.
تقوم modelOverrides بتعيين حدود الواجهة والحجم والمعلمات حسب الطراز. يحتوي كل عنصر على models (مصفوفة طراز ID، تدعم * حرف البدل) وsubmit.
- يتم استخدام المطابقة الأولى بالترتيب؛ إذا لم يكن هناك تطابق، يتم استخدام تكوين المستوى الأعلى.
- تحل التطابقات submit وeditSubmit محل تكوين الالتزام ذي المستوى الأعلى. عندما يتم حذف editSubmit من هذا العنصر، يتم استخدام submit لهذا العنصر أيضًا لتحرير الصور المرجعية.
- يمكن تغطية poll وimageSize وcapabilityRules وdisabledParameterValues بشكل منفصل. عند الحذف، سيتم استخدام الحقول المقابلة ذات المستوى الأعلى. capabilityRules املأ [] لمسح قواعد المجموعة الموروثة.

يضبط imageSize كيفية تحديد المستخدم لحجم الصورة في عمود معلمة إنشاء الصورة. يمكن كتابتها على المستوى الأعلى للمورد، أو يمكن ضبطها بشكل منفصل لنماذج مختلفة في modelOverrides. عند عدم كتابته، يتم الاحتفاظ بطريقة اختيار الحجم الأصلي للنموذج. تتم تعبئة خيارات النسبة والعتاد وفقًا لوثيقة الواجهة.
- {"mode":"pixels"}: السماح للمستخدم بتحديد أو إدخال عرض وارتفاع محددين، مثل 1536x1024.
- {"mode":"aspect-ratio","ratios":["auto","1:1","16:9"],"resolutions":["1K","2K","4K"]}: حدد الحجم وفقًا للنسبة ومستوى الدقة. ratios املأ عنصرًا واحدًا على الأقل، ويمكنك أيضًا إدراج القيم الخاصة التي تقبلها الواجهة، مثل match_input_image. العنصر الأول في كل صفيف هو القيمة الافتراضية. يقوم resolutions بملء المصفوفة الفارغة عندما تقبل الواجهة النسب فقط.
- بعد أن يحدد المستخدم 16:9 و2K، $params.aspect_ratio هو "16:9" و$params.resolution هو "2K"؛ يتم تعيينها إلى الحقول التي تتطلبها الواجهة في body، على سبيل المثال، سوف يرسل {"aspect_ratio":"$params.aspect_ratio","resolution":"$resolution.lower"} {"aspect_ratio":"16:9","resolution":"2k"}.
- يتم حفظ أسماء العتاد بشكل موحد بأحرف كبيرة؛ بعد تبديل التكوينات، يتم استخدام العنصر الأول عندما لا تكون القيمة الأصلية في الخيار الجديد. يجب تعيين أبعاد البكسل إلى $params.size أو $size.pixels. يقوم وضع التوافق Codex CLI بتمرير أبعاد البكسل عبر $prompt.

حقل submit/editSubmit:
- path: مسار الواجهة، بدون شرطة مائلة بادئة، بدون بادئة / v1/، يدعم العنصر النائب { model }، مثل images/generations أو generateTask/ { model }. تم تكوين مسار استعلام المهمة في poll.path مثل tasks/ { task_id }.
- method: GET أو POST، POST الافتراضي.
- contentType: json أو multipart، submit هو json افتراضيًا، editSubmit هو multipart افتراضيًا.
- query: إرسال كائن المعلمة query، اختياري، مثل {"async":"true"}.
- body: كائن قالب الطلب.
- disabledParameterValues: إلحاق قيمة المعلمة المعطلة بواسطة الواجهة الحالية. على سبيل المثال، قم بتعطيل SVG فقط عند التحرير، واملأ "disabledParameterValues" : {"output_format":["svg"]} في editSubmit.
- omitValues: المفتاح هو اسم متغير القالب، والقيمة هي قائمة القيم التي سيتم حذفها؛ عندما يصل المتغير إلى القائمة، يتم حذف الحقول أو عناصر المصفوفة التي تشير إليه. على سبيل المثال، عندما يكون body هو {"quality":"$params.quality"} وomitValues هو {"$params.quality":["auto"]}، حدد auto لعدم إرسال حقل quality واستخدام الجودة الافتراضية للواجهة؛ حدد high لإرسال {"quality":"high"}. لا يزال يتم الحكم على قواعد القدرة من خلال الجودة المحددة.
- تنطبق قاعدة الحذف فقط على body وquery لنفس submit أو editSubmit، وتدعم JSON وmultipart. يتم حذف قيم المتغيرات التي لها نفس القيمة والنوع الموجودة في القائمة فقط (على سبيل المثال، يختلف الرقم 0 عن السلسلة "0")؛ القيم الثابتة المكتوبة مباشرة في القالب لا تتأثر. عندما لا يتم تكوين omitValues، سيتم إرسال القالب كما هو.
- files: مصفوفة حقول الملفات multipart، تُستخدم فقط لـ contentType=multipart.
- taskIdPath: أرسل مسار المهمة ID JSON في الاستجابة؛ لا تكتب واجهة المزامنة.
- result: قواعد استخراج صورة الاستجابة المتزامنة.

حقل poll:
- path: مسار الواجهة، بدون شرطة مائلة بادئة، بدون بادئة /v1/، يدعم العناصر النائبة { task_id } و { taskId } و { model }، مثل images/tasks/ { task_id } أو tasks/ { task_id } أو statusTask/ { model }.
- method: GET أو POST، GET الافتراضي.
- query: استعلم عن كائن المعلمة query، اختياري، وتدعم القيمة العناصر النائبة { task_id } و { taskId } و { model }.
- intervalSeconds: ثانية الفاصل الزمني للاستقصاء.
- statusPath: مسار حقل حالة استجابة الاستعلام.
- successValues: مصفوفة قيمة حالة النجاح.
- failureValues: مجموعة من قيم حالة الفشل.
- errorPath: مسار سبب الفشل، اختياري.
- result: قواعد استخراج الصور بعد النجاح.

حقل result:
- imageUrlPaths: مجموعة مسار الصورة URL، تدعم * مجموعة أحرف البدل. على سبيل المثال data.*.url، data.result.images.*.url.*.
- b64JsonPaths: مصفوفة مسار الصورة base64، تدعم مصفوفة أحرف البدل *. على سبيل المثال data.*.b64_json.
- يتم تحليل المسارات تلقائيًا عند المرور عبر سلاسل JSON، مثل data.resultJson.resultUrls.*.

متغيرات القالب المتاحة لعمليات الإرسال body وquery:
- $profile.model: النموذج ID تم ملؤه من قبل المستخدم في الإعدادات.
- $prompt: كلمة المطالبة الحالية.
- $mode: text-to-image عندما لا تكون هناك صورة مرجعية، image-to-image عندما تكون هناك صورة مرجعية.
- $params.aspect_ratio: المقياس الذي يحدده المستخدم، مثل "16:9" أو "auto"، للنماذج أو تكوينات الحجم المخصصة التي تدعم تحديد المقياس.
- $params.resolution: مستوى الدقة الذي يحدده المستخدم، مثل "2K".
- $params.size: معلمات الحجم الأصلي للنموذج. في وضع العرض والارتفاع العادي، يكون "1536x1024" أو "auto"؛ في Gemini، Grok والأوضاع المتناسبة الأخرى، قد يكون "16:9"؛ Seedream 5.5 هو "2K" والتروس الأخرى أو "2048x1152" وغيرها من العرض والارتفاع المحدد. استخدم $size.pixels عندما تقبل الواجهة عرضًا وارتفاعًا محددين فقط.
- $params.watermark: مفتاح العلامة المائية Seedream 5.5، القيمة المنطقية، الافتراضي هو false.
- $params.google_search، $params.image_search: تتوافق مع المحولات Google Search وImage Search الخاصة بـ Gemini على التوالي (قيمة منطقية)، والتي يتم إيقاف تشغيلها افتراضيًا. عندما تسمح القاعدة بقيمة واحدة فقط، يتم استخدام هذه القيمة للطلب الحالي فقط.
- $params.thinking_level: مستوى تفكير Gemini، لا يتم إرساله افتراضيًا؛ يمكن تحديده في عمود المعلمة بعد التعيين.
- $resolution.upper، $resolution.lower: الإصدارات ذات الأحرف الكبيرة والصغيرة بنفس مستوى الدقة. عندما يختار المستخدمون 2K، سيحصلون على "2K" و"2k" على التوالي، والتي يمكن تحديدها وفقًا لمتطلبات الواجهة.
- $size.pixels: العرض والارتفاع المحددان المحددان في الطلب، بصيغة "عرض x height". يرسل القالب {"size":"$size.pixels"} {"size":"2048x1152"} عندما يكون الحجم 2048x1152؛ عندما يكون هناك ترس أو نسبة فقط ولا يوجد عرض وارتفاع محدد، لا يتم إرسال حقل size. يمكن أيضًا إرسال العرض والارتفاع المحسوب بواسطة النسبة الثابتة Seedream من خلال هذا المتغير، ويتم إرسال المعلمات المعينة الأخرى كالمعتاد.
- $params.quality: قيمة الجودة بعد معالجة التطبيق، مثل "auto"، "high"؛ يوفر التطبيق auto، low أو medium لـ Grok Imagine Image 2.0، ويغفل هذه القيمة لـ Gemini، Seedream 5.5 ونماذج الصور Grok المتبقية.
- $params.output_format، $params.output_compression، $params.moderation: تنسيق الإخراج المحدد بواسطة المستخدم وجودة الضغط ومستوى المراجعة.
- $params.n: كمية النشر التي حددها المستخدم.
- $params.complexity، $params.frame_count، $params.frame_duration_ms، $params.svg: تتوفر معلمات GPT Image 2.6 فقط عندما يكون الطراز ID هو GPT Image 2.6 وما فوق؛ يتم حذف complexity عندما يكون التعقيد هو auto، ويتم تمرير معلمات الإطار فقط عند إخراج GIF، ويتم تمرير svg فقط عند إخراج SVG، وتكون القيمة {"model":"SVG 编写模型 ID"}؛ تم تكوين SVG وتتضمن قوة الاستدلال أيضًا "reasoning": {"effort":"قوة المنطق"}.
- $params.background: تدعم GPT Image وSeedream 5.5 وNano Banana 3 auto أو transparent أو opaque. عند معالجة الخلفيات الشفافة محليًا، يتم إعطاء الأولوية لـ opaque. عندما لا تقبل الواجهة opaque، يمكن تمرير auto.
- $inputImages.dataUrls: الصورة المرجعية لصفيف data URL؛ سيتم حذف هذا الحقل تلقائيًا في حالة عدم وجود صورة مرجعية.
- $inputImages.base64: مجموعة base64 للصورة المرجعية، باستثناء البادئة \`data:image/png;base64,\`؛ سيتم حذف هذا الحقل تلقائيًا في حالة عدم وجود صورة مرجعية.
- $inputImages.urls: مصفوفة رابط الصورة المرجعية، والتي تحتوي فقط على الصور المرجعية المضافة في مربع الإدخال "+ → إضافة رابط"؛ إذا لم تكن هناك صورة مرجعية، فسيتم حذف هذا الحقل تلقائيًا. عند التهيئة لاستخدامها فقط لنقل الصور المرجعية، إذا كانت هناك صور مرجعية لم تتم إضافتها من خلال الروابط، فسيتم الإبلاغ عن خطأ أثناء الإرسال.
- $mask.dataUrl: خريطة القناع data URL، تم حذفها في حالة عدم وجود قناع. تحتاج واجهة التحرير إلى تعيين هذا المتغير أو تكوين حقل ملف multipart من source إلى mask لاستخدام القناع.

مثال multipart files:
- {"field":"image[]","source":"inputImages","array":true}
- {"field":"mask","source":"mask"}`

export const CUSTOM_PROVIDER_EXAMPLES = `## مثال على الواجهة المتزامنة
{"customProviders":[{"id":"custom-example-sync","name":"مثال لموفر المزامنة","submit":{"path":"images/generations","method":"POST","contentType":"json","body":{"model":"$profile.model","prompt":"$prompt","size":"$params.size","quality":"$params.quality","output_format":"$params.output_format","moderation":"$params.moderation","output_compression":"$params.output_compression","n":"$params.n","background":"$params.background"},"result":{"imageUrlPaths":["data.*.url"],"b64JsonPaths":["data.*.b64_json"]}},"editSubmit":{"path":"images/edits","method":"POST","contentType":"multipart","body":{"model":"$profile.model","prompt":"$prompt","size":"$params.size","quality":"$params.quality","output_format":"$params.output_format","moderation":"$params.moderation","output_compression":"$params.output_compression","n":"$params.n","background":"$params.background"},"files":[{"field":"image[]","source":"inputImages","array":true},{"field":"mask","source":"mask"}],"result":{"imageUrlPaths":["data.*.url"],"b64JsonPaths":["data.*.b64_json"]}}}],"profiles":[{"id":"custom-example-sync-profile","name":"مثال لموفر المزامنة","provider":"custom-example-sync","baseUrl":"https://api.example.com/v1","apiMode":"images","model":"gpt-image-2.6-sunburst"}]}

## مثال على الواجهة غير المتزامنة
{"customProviders":[{"id":"custom-example-async","name":"مثال لمزود الخدمة غير المتزامن","submit":{"path":"images/generations","method":"POST","contentType":"json","query":{"async":"true"},"body":{"model":"$profile.model","prompt":"$prompt","size":"$params.size","n":"$params.n","background":"$params.background"},"taskIdPath":"data"},"editSubmit":{"path":"images/edits","method":"POST","contentType":"multipart","query":{"async":"true"},"body":{"model":"$profile.model","prompt":"$prompt","size":"$params.size","n":"$params.n","background":"$params.background"},"files":[{"field":"image[]","source":"inputImages","array":true}],"taskIdPath":"data"},"poll":{"path":"images/tasks/{task_id}","method":"GET","intervalSeconds":5,"statusPath":"data.status","successValues":["SUCCESS"],"failureValues":["FAILURE"],"errorPath":"data.fail_reason","result":{"imageUrlPaths":["data.data.data.*.url"],"b64JsonPaths":["data.data.data.*.b64_json"]}}}],"profiles":[{"id":"custom-example-async-profile","name":"مثال لمزود الخدمة غير المتزامن","provider":"custom-example-async","baseUrl":"","apiMode":"images","model":"gpt-image-2.6-sunburst"}]}

## مثال على واجهة المهام الموحدة
{"customProviders":[{"id":"custom-example-task","name":"مثال لمزود خدمة المهام","submit":{"path":"images/generations","method":"POST","contentType":"json","body":{"model":"$profile.model","prompt":"$prompt","n":"$params.n","size":"$params.size","resolution":"2k","quality":"$params.quality","image_urls":"$inputImages.dataUrls"},"taskIdPath":"data.0.task_id"},"poll":{"path":"tasks/{task_id}","method":"GET","query":{"language":"zh"},"intervalSeconds":5,"statusPath":"data.status","successValues":["completed"],"failureValues":["failed","cancelled"],"errorPath":"data.error.message","result":{"imageUrlPaths":["data.result.images.*.url.*"],"b64JsonPaths":[]}}}],"profiles":[{"id":"custom-example-task-profile","name":"مثال لمزود خدمة المهام","provider":"custom-example-task","baseUrl":"","apiMode":"images","model":"gpt-image-2.6-sunburst"}]}`

export const CUSTOM_PROVIDER_LLM_PROMPT = `# دور
أنت مساعد تحليل المستندات API. مهمتك هي إنشاء مستند API بناءً على الصورة المقدمة من قبل المستخدم وإنشاء تكوين مزود الخدمة المخصص JSON الذي يمكن استيراده بواسطة هذا التطبيق. إذا كان المستند ينتمي إلى قناة New API ويحتاج فقط إلى الاتصال بـ GPT Image أو Gemini أو Grok أو Seedream 5.5، فيمكن إخراج JSON الذي يحتوي على profiles فقط ("provider": "new-api") مباشرة دون إنشاء customProviders.

# سير العمل
1. اطلب أولاً من المستخدم رابط وثائق API أو نص التوثيق الكامل.
2. إذا كانت البيئة الحالية تدعم قراءة الروابط، فاقرأها بنشاط؛ وإلا، يُطلب من المستخدم لصق محتوى المستند.
3. تحديد واجهة الإرسال، وواجهة إنشاء الرسم البياني، وواجهة الاستعلام عن المهام غير المتزامنة، وقيمة الحالة، ومسار الصورة الناتج، وقيم المعلمات المسموح بها من المستند.
4. إذا تم تحديد النموذج الافتراضي ID أو API Base URL في المستند، فاملأه في profiles؛ إذا لم تكن الواجهة ضمن المسار / v1، فيجب أن ينتهي baseUrl بـ / (مثل https://api.example.com/ مع path=api/image-tasks)، بحيث يتم الطلب مباشرة بناءً على العنوان دون إكمال / v1؛ إذا لم يتم تحديد النموذج ID، يقوم model بملء "gpt-image-2.6-sunburst"؛ إذا لم يتم تحديد API Base URL، فإن baseUrl يترك السلسلة "" فارغة ويتم ملؤها بعد أن يستوردها المستخدم.
5. يتم إخراج JSON النهائي. يتم ملء API Key بعد قيام المستخدم باستيراده.

# هيكل الإخراج
يحتوي إخراج موفر الخدمة المخصص JSON على حقلين من المستوى الأعلى:
- customProviders: مصفوفة Manifest لموفر الخدمة المخصصة، يصف كل عنصر قواعد تعيين الواجهة لمزود الخدمة.
- profiles: صفيف تكوين API، يصف كل عنصر تكوين اتصال قابل للاستخدام مباشرة، مع الإشارة إلى مزود الخدمة في customProviders.

## عنصر customProviders (Manifest)
${CUSTOM_PROVIDER_MANIFEST_SPEC}

## عنصر profiles
الحقول لكل عنصر في تكوين الموفر المخصص:
- id: المعرف الفريد للتكوين. يتم إنشاؤه تلقائيًا عند إنشاء JSON، ويوصى باستخدام { provider-id }-profile أو أي لغة إنجليزية أخرى غير مكررة ID.
- isDefault: فقط عندما يحتوي profiles على تكوينات متعددة، قم بملء true للتكوين الافتراضي المعين مسبقًا، واحذف التكوينات الأخرى؛ تكوين واحد فقط يمكن أن يكون true. لا تملأه عندما يكون هناك تكوين واحد فقط. يتم تحديد الخيار الافتراضي تلقائيًا عندما يستخدمه المستخدمون الجدد لأول مرة.
- showInModelList: اختياري، false افتراضي. عند التعيين على true، سيتم عرض هذا التكوين ونموذجه في قائمة النماذج في مربع الإدخال بالصفحة الرئيسية.
- name: قم بتكوين الاسم لتسهيل تعريف المستخدم.
- provider: id المطابق لعنصر في customProviders.
- baseUrl: العنوان الأساسي API. إذا كانت الوثيقة تنص على ذلك بوضوح، فاملأ العنوان بالكامل؛ إذا لم تكن الواجهة ضمن المسار / v1، فيجب أن تنتهي بـ / (مثل https://api.example.com/ مع path=api/image-tasks)؛ وإلا، فاترك السلسلة الفارغة "".
- apiProxy: اختياري. يمكن تعيين موفر الخدمة المخصصة المتزامن فقط على true، والذي يُستخدم لإخفاء عنوان المنبع الحقيقي باستخدام وكيل API من جانب النشر؛ لا تقم بتمكين تكوينات المهام غير المتزامنة بما في ذلك taskIdPath أو poll، ولا يدعم التطبيق موفري الخدمة المخصصة غير المتزامنة باستخدام الوكلاء.
- apiMode: ثابت على "images".
- model: الموديل ID. إذا كانت وثائق API تحدد نموذجًا افتراضيًا، فقم بملء هذه القيمة؛ وإلا استخدم "gpt-image-2.6-sunburst". إذا لم تتم تغطية imageSize وتم استخدام حكم النموذج المدمج، فسيتم رفض نماذج الجيل القديم التي لم تعد مدعومة.
- transparentBackgroundMethod: اختياري، \`"api"\` (افتراضي) أو \`"local"\`. املأ \`"local"\` عندما لا تدعم الواجهة الخلفية الشفافة الأصلية.

حدود مفتاح النشر: يُحظر على المعلمات profile المعينة مسبقًا LOCK_PRESET_CONFIG_PARAMS بخلاف API Key تحرير provider Manifest المعينة مسبقًا؛ لا يمكن حذف provider عندما تتم الإشارة إليه بواسطة الإعداد المسبق المقفل حاليًا profile، ويمكن حذفه بعد إلغاء الإشارة إليه. يحظر PREVENT_PRESET_CONFIG_DELETION حذف الإعدادات المسبقة profile وprovider؛ يسمح SHOW_PRESET_CONFIG_ONLY فقط باستخدام الإعداد المسبق profile المنشور حاليًا، ويحظر إنشاء provider ونسخه وحذفه وسحبه وتبديله وإدارة provider المخصص. API Key قابل للتحرير دائمًا.

لا تقم بتضمين apiKey في profiles (يمكن للمستخدمين ملؤه بأنفسهم بعد الاستيراد).

# متطلبات الإخراج
- يحتوي الرد النهائي على كتلة التعليمات البرمجية \`\`\` json فقط، ويوجد داخل كتلة التعليمات البرمجية كائن JSON.
- يجب أن يحتوي مخرج موفر الخدمة المخصص على حقلين من المستوى الأعلى، customProviders وprofiles؛ New API المدمج يخرج فقط profiles.
- لا تقم بإضافة نص توضيحي خارج كتلة التعليمات البرمجية.
- لا تقم بإخراج API Key وAuthorization header.
- إذا أعاد المستند task_id، فيجب تكوين taskIdPath وpoll.
- إذا كانت النتيجة URL عبارة عن مصفوفة، فيجب كتابة المسار إلى عنصر المصفوفة، على سبيل المثال: data.result.images.*.url.* .
- عندما يحتوي profiles على تكوينات متعددة، قم بإخراج isDefault: true فقط للتكوين الافتراضي المعين مسبقًا، واحذف هذا الحقل للتكوينات المسبقة الشائعة الأخرى؛ لا تقم بإخراج isDefault عندما يكون هناك تكوين واحد فقط.

${CUSTOM_PROVIDER_EXAMPLES}`
