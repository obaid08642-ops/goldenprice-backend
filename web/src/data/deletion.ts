// Data-deletion page content (en + ar, editorial — same pattern as comparisons.ts).
// Written to match what the backend actually stores (see the compliance audit):
// API clients (email, purpose, plan, scopes, daily usage), price alerts (email),
// contact messages (name, email, message, sender network address), push tokens.
// Two accuracy rules baked in: no settings screen exposes the push token, so the
// text never claims one does; and refunds follow the API terms (pro-rata by days
// not used — owner decision 2026-12-02), never "no refund".
export interface DeletionText {
  title: string;
  intro: string;
  holdH: string;
  items: { h: string; p: string }[];
  stats: string;
  howH: string;
  how: string;
  contactLink: string;
  nextH: string;
  next: string;
  excIntro: string;
  exceptions: string[];
  privacyLinkLabel: string;
  privacyLinkLine: string;
}

export const DELETION: Record<"en" | "ar", DeletionText> = {
  en: {
    title: "Delete your data",
    intro:
      "Radar Price does not use accounts or logins, but some features store a small amount of personal data. You can ask us to delete all of it at any time.",
    holdH: "What we may hold about you, and what deletion removes",
    items: [
      {
        h: "API key requests and plans",
        p: "your email address, the purpose you wrote, your plan and scopes, and your per-day usage totals. Deleting this also permanently disables your API key.",
      },
      {
        h: "Price alerts",
        p: "your email address and the alerts you set. You can also delete an alert yourself at any time with the cancel link in any alert email.",
      },
      {
        h: "Contact messages",
        p: "your name, email address, the message you sent us, and the network address it was sent from.",
      },
      {
        h: "Web-push subscriptions and Telegram alerts",
        p: "if you enabled browser notifications, the subscription endpoint, its encryption keys, language, country, notification preferences and the alerts on it; if you set Telegram alerts, your chat id and thresholds. Neither is linked to your email: turning notifications off or deleting the alerts in the bot stops delivery, idle subscriptions are deleted after 180 days, alerts after 90 days, and we can delete by endpoint or chat id on request.",
      },
      {
        h: "Push notifications (app)",
        p: "if you allowed notifications in the app, we hold your device's push token so alerts can reach you. The token is not linked to your name or email, so we cannot find it from your email address; turning notifications off in your device settings, or uninstalling the app, stops delivery immediately, and tokens that can no longer be delivered to are deleted and never used for anything else.",
      },
    ],
    stats:
      "Our visit statistics cannot be deleted per person because they are never stored per person: they are anonymous daily totals (page, country, device type, language) with no address, cookie or identifier attached.",
    howH: "How to request deletion",
    how: "Use the form below with the same email address you used for the key, alert or message: choose delete or export, and we email a confirmation code to that address. Entering the code executes the request immediately — export shows your data, deletion removes it and confirms the counts. You can also email support@radarprice.org saying \u201cdelete my data\u201d or \u201cexport my data\u201d.",
    contactLink: "Go to the contact page",
    nextH: "What happens next",
    next: "The confirmation code proves the request came from the address on file. Self-serve deletion completes at once with a counts summary; requests by email are completed within 30 days, usually much sooner, with a confirmation naming what was deleted. A completed request is kept only as an anonymised proof record (hashed email, counts, date).",
    excIntro: "Two honest exceptions:",
    exceptions: [
      "If you bought a paid plan, the payment itself was processed by PayPal or NOWPayments; their transaction records are kept by them under their own privacy policies and legal duties, and we cannot delete those. Deleting your data with us ends the plan immediately and the key stops working; any refund for the unused part of a paid period follows the API terms, which refund the days you did not use.",
      "Records we are legally required to keep, if any ever apply, are kept only for that purpose and deleted when the duty ends.",
    ],
    privacyLinkLabel: "Delete your data",
    privacyLinkLine: "what we hold about you, and how to ask us to delete it.",
  },
  ar: {
    title: "احذف بياناتك",
    intro:
      "لا يستخدم «رادار الأسعار» حسابات أو تسجيل دخول، لكن بعض المزايا تخزّن قدراً صغيراً من البيانات الشخصية. يمكنك أن تطلب منا حذفها كلها في أي وقت.",
    holdH: "ما قد نحتفظ به عنك، وما الذي يزيله الحذف",
    items: [
      {
        h: "طلبات مفاتيح API والخطط",
        p: "بريدك الإلكتروني، والغرض الذي كتبته، وخطتك ونطاقاتك، ومجاميع استخدامك اليومية. وحذف هذا يعطّل مفتاح API الخاص بك نهائياً أيضاً.",
      },
      {
        h: "تنبيهات الأسعار",
        p: "بريدك الإلكتروني والتنبيهات التي ضبطتها. ويمكنك أيضاً حذف أي تنبيه بنفسك في أي وقت عبر رابط الإلغاء الموجود في أي بريد تنبيه.",
      },
      {
        h: "رسائل التواصل",
        p: "اسمك وبريدك الإلكتروني والرسالة التي أرسلتها إلينا، وعنوان الشبكة الذي أُرسلت منه.",
      },
      {
        h: "اشتراكات إشعارات الويب وتنبيهات تيليجرام",
        p: "إذا فعّلت إشعارات المتصفح: نقطة وصول الاشتراك ومفاتيح تشفيره واللغة والدولة وتفضيلات الإشعارات والتنبيهات عليه؛ وإذا ضبطت تنبيهات تيليجرام: معرّف محادثتك وحدودها. ولا يرتبط أيٌّ منهما ببريدك: إيقاف الإشعارات أو حذف التنبيهات في البوت يوقف الوصول، وتُحذف الاشتراكات الخاملة بعد 180 يومًا والتنبيهات بعد 90 يومًا، ويمكننا الحذف بنقطة الوصول أو معرّف المحادثة عند الطلب.",
      },
      {
        h: "الإشعارات الفورية (التطبيق)",
        p: "إذا سمحت بالإشعارات في التطبيق، نحتفظ برمز الإشعارات الخاص بجهازك حتى تصلك التنبيهات. وهذا الرمز غير مرتبط باسمك أو بريدك الإلكتروني، فلا يمكننا العثور عليه من عنوان بريدك؛ وإيقاف الإشعارات من إعدادات جهازك، أو إلغاء تثبيت التطبيق، يوقف الوصول فوراً، والرموز التي لم يعد ممكناً الوصول إليها تُحذف ولا تُستخدم لأي غرض آخر أبداً.",
      },
    ],
    stats:
      "لا يمكن حذف إحصاءات الزيارات لكل شخص على حدة، لأنها لا تُخزَّن لكل شخص أصلاً: فهي مجاميع يومية مجهولة الهوية (الصفحة، والبلد، ونوع الجهاز، واللغة) دون أي عنوان أو ملف تعريف أو معرّف مرتبط بها.",
    howH: "كيف تطلب الحذف",
    how: "استخدم النموذج أدناه بنفس عنوان البريد الذي استخدمته للمفتاح أو التنبيه أو الرسالة: اختر الحذف أو التصدير، ونرسل رمز تأكيد إلى ذلك العنوان. إدخال الرمز ينفّذ الطلب فورًا — التصدير يعرض بياناتك، والحذف يزيلها ويؤكد الأعداد. ويمكنك أيضًا مراسلة support@radarprice.org بعبارة «احذف بياناتي» أو «صدّر بياناتي».",
    contactLink: "اذهب إلى صفحة التواصل",
    nextH: "ماذا يحدث بعد ذلك",
    next: "رمز التأكيد يثبت أن الطلب جاء من العنوان المسجّل. الحذف الذاتي يكتمل فورًا مع ملخص بالأعداد؛ وطلبات البريد تُنجز خلال 30 يومًا، وعادة قبل ذلك بكثير، مع تأكيد يذكر ما حُذف. ويُحتفظ بالطلب المكتمل فقط كسجل إثبات مجهّل (بريد مجزّأ، أعداد، تاريخ).",
    excIntro: "استثناءان بصراحة:",
    exceptions: [
      "إذا اشتريت خطة مدفوعة، فالدفع نفسه عالجته PayPal أو NOWPayments؛ وسجلات معاملاتهما يحتفظان بها وفق سياسات الخصوصية والواجبات القانونية الخاصة بهما، ولا يمكننا حذفها. حذف بياناتك لدينا ينهي الخطة فوراً ويتوقف المفتاح عن العمل؛ وأي استرداد عن الجزء غير المستخدم من فترة مدفوعة يخضع لشروط API، التي تردّ قيمة الأيام التي لم تستخدمها.",
      "السجلات التي يلزمنا القانون بالاحتفاظ بها، إن انطبق أي منها يوماً، تُحفظ لذلك الغرض فقط وتُحذف عند انتهاء الالتزام.",
    ],
    privacyLinkLabel: "احذف بياناتك",
    privacyLinkLine: "ما نحتفظ به عنك، وكيف تطلب حذفه.",
  },
};
