# محاكاة الخطأ المحلي API

يتم استخدام هذا البرنامج النصي لإعادة إنتاج الحالات الشاذة في واجهة الصورة في بيئة المتصفح، مع التركيز على سيناريوهات مثل النطاقات المشتركة، والشذوذات في بنية الاستجابة، وعرض الاستجابة الأصلية، ونسخ الصورة الأصلية URL.

## ابدأ

```powershell
npm run mock:api
```

المراقبة الافتراضية: `http://127.0.0.1:8787`.

إذا كنت بحاجة إلى تعديل المنفذ:

```powershell
$env:MOCK_IMAGE_API_PORT="8788"; npm run mock:api
```

## التكوين المتوافق مع OpenAI

قم بإنشاء تكوين متوافق مع OpenAI في إعدادات التطبيق:

- نوع مزود الخدمة: متوافق مع OpenAI
- عنوان API: املأ النموذج أدناه، على سبيل المثال `http://127.0.0.1:8787/url-cors-block`
- API Key: أي سلسلة غير فارغة، مثل `mock`
- وضع API: `Images API`
- الموديل: أي قيمة، مثل `mock`

ستقوم خدمة المحاكاة بقراءة `n` في نص الطلب وإرجاع نتائج 10 على الأكثر. بعد ضبط عدد الصور في التطبيق على 2 أو أكثر، ستعيد أوضاع مثل `url-cors-block` صورًا متعددة URL في وقت واحد، والتي يمكن استخدامها لاختبار النافذة المنبثقة "رابط الصورة الأصلية".

الأوضاع المتاحة:

- `http://127.0.0.1:8787/url-cors-block`: نجح طلب API، لكن الصورة التي تم إرجاعها URL لا تحتوي على رأس CORS، وفشل المتصفح في تنزيل الصورة.
- `http://127.0.0.1:8787/url-ok`: طلب API ناجح. تحتوي الصورة URL على رأس CORS ويجب إنشاؤها بنجاح.
- `http://127.0.0.1:8787/b64`: يقوم API بإرجاع `b64_json` مباشرةً، والذي يجب إنشاؤه بنجاح.
- `http://127.0.0.1:8787/wrong-shape`: يُرجع كائنًا غير OpenAI JSON مثل `data.url`، ولا يتوافق مع بنية OpenAI `data[]`، ويجب أن يعرض "عرض محتوى الاستجابة الأصلية".
- `http://127.0.0.1:8787/no-recognizable` : يقوم بإرجاع `data[]`، ولكن لا يوجد `url` أو `b64_json`، ويجب عرض "عرض محتوى الاستجابة الأصلية".
- `http://127.0.0.1:8787/empty`: تم إرجاع `data[]` فارغ، ويجب عرض "عرض محتوى الاستجابة الأصلية".
- `http://127.0.0.1:8787/url-404`: إرجاع الصورة URL، ولكن تنزيل الصورة HTTP 404.
- `http://127.0.0.1:8787/url-redirect-cors-block`: إرجاع الصورة المعاد توجيهها URL، ولا تحتوي الصورة النهائية على رأس CORS.
- `http://127.0.0.1:8787/http-error`: تقوم API بإرجاع HTTP 500 ورسالة الخطأ.
- `http://127.0.0.1:8787/invalid-json`: تقوم API بإرجاع JSON غير القانوني.
- `http://127.0.0.1:8787/slow`: API يؤخر العودة. يمكنك تقليل المهلة في التكوين لاختبار المهلة.
- `http://127.0.0.1:8787/api-no-cors`: API نفسه لا يُرجع رأس CORS ويجب أن يفشل المتصفح أثناء مرحلة طلب API.
- `http://127.0.0.1:8787/alternating-http-error`: يتم إرجاع HTTP 500 في كل مرة يتم فيها تقديم طلب، ويمكن استخدامه مع الاختبار المتزامن متعدد الرسوم البيانية لـ "الفشل الجزئي".
- `http://127.0.0.1:8787/drop-image-tool`: عند محاكاة إعادة توجيه API، يتم تجاهل أداة `image_generation` ولكن يتم الاحتفاظ بـ `tool_choice` ويتم إرجاع `Tool choice 'required' must be specified with 'tools' parameter.`؛ يجب أن يقوم التطبيق بالإبلاغ عن هذا الخطأ والمطالبة بتغيير الواجهة أو النموذج الذي يدعم الأداة.

تحتاج الأوضاع المرتبطة بالبث إلى تمكين "البث" في التكوين:

- `http://127.0.0.1:8787/stream-unsupported`: تعرض طلبات الدفق خطأً نصيًا HTTP 400 ويجب أن تطالبك بإغلاق الدفق.
- `http://127.0.0.1:8787/stream-invalid-json`: حدث SSE `data:` غير قانوني JSON، يجب أن يطالب بعدم إمكانية تحليل تنسيق بيانات الدفق.
- `http://127.0.0.1:8787/stream-no-data`: إرجاع `text/event-stream`، لكن لا يوجد حدث `data:` صالح.
- `http://127.0.0.1:8787/stream-failed-event`: تقوم SSE بإرجاع حدث `*.failed`.
- `http://127.0.0.1:8787/stream-error-object`: SSE ترجع `{ "error": { "message": ... } }`.
- `http://127.0.0.1:8787/stream-no-final`: يقوم SSE بإرجاع الصورة المتوسطة فقط، وليس الصورة النهائية.
- `http://127.0.0.1:8787/stream-no-usable`: تقوم SSE بإرجاع حدث إكمال، ولكن لا تتوفر بيانات صورة.

إذا كنت تستخدم وضع `Responses API`، يمكنك أيضًا استخدام المسار أعلاه. ستعيد `empty` و`no-recognizable` و`wrong-shape` بنية Responses التي لا يمكنها استخراج الصور.

## تكوين مزود الخدمة المخصص

يمكن استيراد موفري الخدمة المخصصين التاليين لمحاكاة صور JSON بهياكل غير OpenAI:

```json
{
  "id": "mock-failure-api",
  "name": "محاكاة الخطأ المحلي",
  "template": "http-image",
  "submit": {
    "path": "custom/random-image",
    "method": "POST",
    "contentType": "json",
    "body": {
      "model": "$profile.model",
      "prompt": "$prompt",
      "size": "$params.size",
      "quality": "$params.quality",
      "output_format": "$params.output_format",
      "n": "$params.n"
    },
    "result": {
      "imageUrlPaths": ["data.url", "data.images.*.url"],
      "b64JsonPaths": []
    }
  }
}
```

قم بإنشاء تكوين API بعد الاستيراد:

- نوع مزود الخدمة: `محاكاة الخطأ المحلي`
- عنوان API: `http://127.0.0.1:8787`
- API Key: أي سلسلة غير فارغة، مثل `mock`
- الموديل: يمكن ملء `mock:url-cors-block` أو `mock:url-ok` أو `mock:no-recognizable` أو `mock:http-error`

تركيز الاختبار:

- `mock:url-cors-block`: يمكن لموفر الخدمة المخصص استخراج `data.url`، لكن فشل تنزيل الصورة بسبب تقاطع المجال، ويجب عرض عملية URL الأصلية للصورة.
- `mock:url-cors-block` وعدد الصور أكبر من 1: سيرجع موفر الخدمة المخصص `data.images[]` ويجب عرض نافذة منبثقة تحتوي على عدة URL.
- `mock:url-ok`: يمكن لموفر الخدمة المخصص استخراج `data.url`، ويمكن تنزيل الصورة، ويجب إنشاؤها بنجاح.
- `mock:no-recognizable`: لا تحتوي الاستجابة على صورة لاستخراجها، ويجب عرض "عرض محتوى الرد الأصلي".
- `mock:http-error`: تقوم الواجهة مباشرة بإرجاع خطأ في الخادم.

## تكوين مزود الخدمة غير المتزامن المخصص

يمكن استيراد موفر الخدمة المخصص التالي لمحاكاة واجهة المهمة التي يتم استقصاؤها بعد الإرسال:

```json
{
  "id": "mock-async-failure-api",
  "name": "محاكاة الخطأ غير المتزامن المحلي",
  "template": "http-image",
  "submit": {
    "path": "custom/async-submit",
    "method": "POST",
    "contentType": "json",
    "body": {
      "model": "$profile.model",
      "prompt": "$prompt",
      "size": "$params.size",
      "quality": "$params.quality",
      "n": "$params.n"
    },
    "taskIdPath": "data"
  },
  "poll": {
    "path": "custom/tasks/{task_id}",
    "method": "GET",
    "intervalSeconds": 1,
    "statusPath": "data.status",
    "successValues": ["SUCCESS"],
    "failureValues": ["FAILURE"],
    "errorPath": "data.fail_reason",
    "result": {
      "imageUrlPaths": ["data.data.data.*.url"],
      "b64JsonPaths": ["data.data.data.*.b64_json"]
    }
  }
}
```

قم بإنشاء تكوين API بعد الاستيراد:

- نوع مزود الخدمة: `محاكاة الخطأ غير المتزامن المحلي`
- عنوان API: `http://127.0.0.1:8787`
- API Key: أي سلسلة غير فارغة، مثل `mock`
- الموديل: يمكن ملء `mock:url-cors-block` أو `mock:url-ok` أو `mock:b64` أو `mock:async-failure` أو `mock:async-no-task-id` أو `mock:async-empty`

تركيز الاختبار:

- `mock:url-ok`: أرسل مهمة الإرجاع ID، وتم الاستقصاء بنجاح وتم إرجاع الصور القابلة للتنزيل.
- `mock:b64`: أرسل مهمة الإرجاع ID، واستقصي بنجاح وأرجع `b64_json`.
- `mock:async-failure`: يقوم الاستقصاء بإرجاع حالة الفشل ويحصل على رسالة الخطأ من `data.fail_reason`.
- `mock:async-no-task-id`: تم الإرسال بنجاح ولكن المهمة ID مفقودة، ويجب عرض محتوى الاستجابة الأصلية.
- `mock:async-empty`: تم الاستقصاء بنجاح ولكن لا توجد صورة لاستخراجها، ويجب عرض محتوى الرد الأصلي.
