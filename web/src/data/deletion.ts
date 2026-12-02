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
        h: "Push notifications (app)",
        p: "if you allowed notifications in the app, we hold your device's push token so alerts can reach you. The token is not linked to your name or email, so we cannot find it from your email address; turning notifications off in your device settings, or uninstalling the app, stops delivery immediately, and tokens that can no longer be delivered to are deleted and never used for anything else.",
      },
    ],
    stats:
      "Our visit statistics cannot be deleted per person because they are never stored per person: they are anonymous daily totals (page, country, device type, language) with no address, cookie or identifier attached.",
    howH: "How to request deletion",
    how: "Send the request from the same email address you used for the key, alert or message, using the contact form on our contact page or by emailing support@radarprice.org, and simply say \u201cdelete my data\u201d. If you are asking about an API key, quoting your request ID helps us find it faster.",
    contactLink: "Go to the contact page",
    nextH: "What happens next",
    next: "We verify the request came from the address on file, delete the records listed above, and email you a confirmation naming what was deleted. We complete requests within 30 days, and usually much sooner.",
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
        h: "الإشعارات الفورية (التطبيق)",
        p: "إذا سمحت بالإشعارات في التطبيق، نحتفظ برمز الإشعارات الخاص بجهازك حتى تصلك التنبيهات. وهذا الرمز غير مرتبط باسمك أو بريدك الإلكتروني، فلا يمكننا العثور عليه من عنوان بريدك؛ وإيقاف الإشعارات من إعدادات جهازك، أو إلغاء تثبيت التطبيق، يوقف الوصول فوراً، والرموز التي لم يعد ممكناً الوصول إليها تُحذف ولا تُستخدم لأي غرض آخر أبداً.",
      },
    ],
    stats:
      "لا يمكن حذف إحصاءات الزيارات لكل شخص على حدة، لأنها لا تُخزَّن لكل شخص أصلاً: فهي مجاميع يومية مجهولة الهوية (الصفحة، والبلد، ونوع الجهاز، واللغة) دون أي عنوان أو ملف تعريف أو معرّف مرتبط بها.",
    howH: "كيف تطلب الحذف",
    how: "أرسل الطلب من نفس عنوان البريد الإلكتروني الذي استخدمته للمفتاح أو التنبيه أو الرسالة، عبر نموذج التواصل في صفحة التواصل لدينا أو بالبريد إلى support@radarprice.org، واكتب ببساطة: «احذف بياناتي». وإذا كان طلبك يخص مفتاح API، فإن ذكر رقم الطلب يساعدنا على العثور عليه أسرع.",
    contactLink: "اذهب إلى صفحة التواصل",
    nextH: "ماذا يحدث بعد ذلك",
    next: "نتحقق من أن الطلب جاء من العنوان المسجّل لدينا، ثم نحذف السجلات المذكورة أعلاه، ونرسل إليك بريداً يؤكد الحذف ويذكر ما تم حذفه. ننجز الطلبات خلال 30 يوماً، وعادة قبل ذلك بكثير.",
    excIntro: "استثناءان بصراحة:",
    exceptions: [
      "إذا اشتريت خطة مدفوعة، فالدفع نفسه عالجته PayPal أو NOWPayments؛ وسجلات معاملاتهما يحتفظان بها وفق سياسات الخصوصية والواجبات القانونية الخاصة بهما، ولا يمكننا حذفها. حذف بياناتك لدينا ينهي الخطة فوراً ويتوقف المفتاح عن العمل؛ وأي استرداد عن الجزء غير المستخدم من فترة مدفوعة يخضع لشروط API، التي تردّ قيمة الأيام التي لم تستخدمها.",
      "السجلات التي يلزمنا القانون بالاحتفاظ بها، إن انطبق أي منها يوماً، تُحفظ لذلك الغرض فقط وتُحذف عند انتهاء الالتزام.",
    ],
    privacyLinkLabel: "احذف بياناتك",
    privacyLinkLine: "ما نحتفظ به عنك، وكيف تطلب حذفه.",
  },
};
