// Strings for the Phase 13 free tools (karat converter, gold savings
// planner). Same pattern as data/widget.ts: these pages are en/ar only,
// so their copy lives here instead of the 97-language dictionaries;
// toolsStrings() falls back to English for any other language code,
// mirroring t()'s en fallback in i18n/ui.ts.

export interface KaratStrings {
  title: string; desc: string; intro: string;
  weight: string; fromKarat: string; customPermille: string; customHint: string;
  pure: string; alloy: string; fineness: string; equivH: string;
  colKarat: string; colPermille: string; colGrams: string;
  note: string; faq: [string, string][]; paras: string[]; parasH: string;
  otherTool: string; otherHref: string;
}
export interface SavingsStrings {
  title: string; desc: string; intro: string;
  target: string; current: string; price: string; priceHint: string;
  monthly: string; monthsWanted: string;
  remaining: string; remainingCost: string; months: string; gramsPerMonth: string;
  requiredMonthly: string; done: string; scenarioH: string;
  colScenario: string; colPrice: string; colCost: string; colMonths: string;
  note: string; faq: [string, string][]; paras: string[]; parasH: string;
  otherTool: string; otherHref: string;
}

const karatEn: KaratStrings = {
  title: "Gold Karat & Purity Converter",
  desc: "Convert a gold weight between karats (24K, 22K, 21K, 18K, 14K, 10K) and fineness per mille, with the pure-gold and alloy grams in your piece. Free, no sign-up.",
  intro: "Enter a weight and its karat — or a fineness stamp such as 875 or 750 — and see how much pure gold the piece holds and what the same pure gold weighs at every standard karat.",
  weight: "Weight (grams)", fromKarat: "Karat", customPermille: "Or fineness stamp (‰, e.g. 875)",
  customHint: "If filled, the stamp wins over the karat selector.",
  pure: "Pure gold", alloy: "Alloy metals", fineness: "Fineness",
  equivH: "The same pure gold at each karat",
  colKarat: "Karat", colPermille: "Fineness (‰)", colGrams: "Equivalent weight (g)",
  note: "Exact arithmetic only: karat ÷ 24 is the fineness fraction, so 21K is 875‰ and 18K is 750‰. This converts metal content, not price — making charges, premiums and buy-back discounts are separate, and a stamped karat can differ from an assayed one.",
  faq: [
    ["How many grams of 18K equal 10 grams of 21K?", "10 g of 21K holds 8.75 g of pure gold. The same pure gold at 18K (750‰) weighs 8.75 ÷ 0.75 = 11.67 g. The converter above does this for any weight and karat pair."],
    ["What does a 875 or 750 stamp mean?", "It is fineness in parts per thousand: 875‰ is 21K gold and 750‰ is 18K. Divide the stamp by 1000 for the pure-gold fraction, or enter it in the converter to see the equivalent karat."],
    ["Does a higher karat always mean a higher price per gram?", "For the metal alone, yes: a 24K gram is entirely pure gold while a 21K gram carries 0.875 g. The final shop price also includes workmanship and margin, which can make a lower-karat designed piece cost more per gram than a plain higher-karat one."],
  ],
  parasH: "Why equivalent weight matters when you buy or sell",
  paras: [
    "Two pieces on a shop scale can weigh the same and hold very different amounts of gold. A 10-gram 21K bracelet carries 8.75 grams of pure gold; a 10-gram 18K bracelet carries 7.5 grams. Comparing them by weight alone — or by the price tag alone — hides a difference of more than a gram of pure metal, which is why jewellers quote karat before weight and why any honest price comparison starts from the pure-gold content this converter shows.",
    "The equivalent-weight table is the practical side of that idea. If a seller offers to exchange your 21K piece for an 18K piece of the same weight, the table shows immediately that equal weight is not equal gold: you would need about 11.67 grams of 18K to match 10 grams of 21K. The same check works in reverse when a buy-back offer is quoted per gram for a karat different from the one you own.",
    "Stamps deserve one caution. A fineness stamp is a claim, not a measurement, and older or unhallmarked pieces can assay below their stamp. Use the converter to understand what a piece should contain, and an assay to learn what it does contain, before a transaction that depends on the difference. Source: Radar Price database. This describes the calculation, not advice to buy or sell.",
  ],
  otherTool: "Gold savings-goal planner", otherHref: "gold-savings",
};

const karatAr: KaratStrings = {
  title: "محول عيار الذهب والنقاء",
  desc: "حوّل وزن الذهب بين العيارات (24 و22 و21 و18 و14 و10) ودرجة النقاء بالألف، مع جرامات الذهب الخالص والسبيكة في قطعتك. مجانًا وبدون تسجيل.",
  intro: "أدخل الوزن والعيار — أو ختم النقاء مثل 875 أو 750 — لترى كم يحمل الذهب من المعدن الخالص، وكم يزن الذهب الخالص نفسه بكل عيار قياسي.",
  weight: "الوزن (جرام)", fromKarat: "العيار", customPermille: "أو ختم النقاء (‰، مثل 875)",
  customHint: "إذا مُلئ الختم فهو المقدَّم على اختيار العيار.",
  pure: "الذهب الخالص", alloy: "معادن السبيكة", fineness: "درجة النقاء",
  equivH: "الذهب الخالص نفسه بكل عيار",
  colKarat: "العيار", colPermille: "النقاء (‰)", colGrams: "الوزن المكافئ (جرام)",
  note: "حساب دقيق فقط: العيار ÷ 24 هو كسر النقاء، فعيار 21 هو 875‰ وعيار 18 هو 750‰. هذا يحوّل محتوى المعدن لا السعر — فالمصنعية والعلاوة وخصم الكسر (المستعمل) بنود منفصلة، وقد يختلف العيار المختوم عن نتيجة الفحص.",
  faq: [
    ["كم جرامًا من عيار 18 يساوي 10 جرامات من عيار 21؟", "عشرة جرامات عيار 21 تحمل 8.75 جرام ذهب خالص. والذهب الخالص نفسه بعيار 18 (750‰) يزن 8.75 ÷ 0.75 = 11.67 جرام. المحول أعلاه يحسب ذلك لأي وزن وأي زوج من العيارات."],
    ["ماذا يعني ختم 875 أو 750؟", "هو النقاء بأجزاء الألف: 875‰ ذهب عيار 21، و750‰ عيار 18. اقسم الختم على 1000 لتحصل على كسر الذهب الخالص، أو أدخله في المحول لترى العيار المكافئ."],
    ["هل العيار الأعلى يعني دائمًا سعر جرام أعلى؟", "للمعدن وحده نعم: جرام عيار 24 ذهب خالص بالكامل، بينما جرام عيار 21 يحمل 0.875 جرام. لكن سعر المتجر النهائي يشمل المصنعية والهامش، فقد تكلف قطعة مصممة بعيار أقل أكثر لكل جرام من قطعة سادة بعيار أعلى."],
  ],
  parasH: "لماذا يهم الوزن المكافئ عند الشراء أو البيع",
  paras: [
    "قطعتان على ميزان المتجر قد تتساويان في الوزن وتختلفان كثيرًا في كمية الذهب. سوار 10 جرامات عيار 21 يحمل 8.75 جرام ذهب خالص، وسوار 10 جرامات عيار 18 يحمل 7.5 جرام فقط. مقارنتهما بالوزن وحده — أو ببطاقة السعر وحدها — تخفي فرقًا يتجاوز جرامًا من المعدن الخالص، ولهذا يذكر الصائغ العيار قبل الوزن، وتبدأ أي مقارنة سعر صادقة من محتوى الذهب الخالص الذي يعرضه هذا المحول.",
    "جدول الوزن المكافئ هو الجانب العملي لهذه الفكرة. إذا عرض بائع استبدال قطعتك عيار 21 بقطعة عيار 18 بالوزن نفسه، يوضح الجدول فورًا أن تساوي الوزن ليس تساوي الذهب: تحتاج نحو 11.67 جرام من عيار 18 لمعادلة 10 جرامات من عيار 21. ويعمل الفحص نفسه بالعكس عندما يُعرض سعر شراء الكسر (المستعمل) للجرام بعيار مختلف عن عيار قطعتك.",
    "تنبيه واحد عن الأختام: ختم النقاء ادعاء لا قياس، والقطع القديمة أو غير المدموغة قد تظهر في الفحص دون ختمها. استخدم المحول لتفهم ما ينبغي أن تحمله القطعة، والفحص لتعرف ما تحمله فعلًا، قبل أي تعامل يتوقف على الفرق. المصدر: قاعدة بيانات رادار الأسعار. هذا وصف للحساب لا نصيحة بيع أو شراء.",
  ],
  otherTool: "مخطط هدف الادخار بالذهب", otherHref: "gold-savings",
};

const savingsEn: SavingsStrings = {
  title: "Gold Savings-Goal Planner",
  desc: "Plan a gold savings goal: target grams, what you already hold, your own gram price and a monthly amount — see the months needed, grams per month and price scenarios. Free, no sign-up.",
  intro: "Set a target weight, enter the gram price you expect to pay (from your local shop or this site's gold page), and see how long a monthly amount takes to reach it — or what monthly amount a deadline requires.",
  target: "Target weight (grams)", current: "Already held (grams)",
  price: "Price per gram (your figure)", priceHint: "Your own entered price, in your currency — the planner never substitutes a live price.",
  monthly: "Monthly amount", monthsWanted: "Or finish within (months)",
  remaining: "Still to buy", remainingCost: "Cost at your entered price",
  months: "Months needed", gramsPerMonth: "Grams per month",
  requiredMonthly: "Required monthly amount", done: "Goal already reached with what you hold.",
  scenarioH: "If the gram price were different (scenarios on your figure, not a forecast)",
  colScenario: "Scenario", colPrice: "Price / gram", colCost: "Remaining cost", colMonths: "Months",
  note: "Arithmetic on figures you enter: it assumes the gram price stays at your entered value and ignores making charges, premiums and buy-back discounts, which differ by shop and piece. Gold prices move — revisit the plan with a fresh gram price rather than treating the month count as a promise.",
  faq: [
    ["How long to save for 50 grams of gold?", "Divide the remaining cost by your monthly amount. For example, 50 g at an entered price of 100 per gram costs 5,000; saving 250 a month reaches it in 20 months at that price. The planner above does this with your own figures and shows ±10% and ±20% price scenarios."],
    ["Should I plan in grams or in money?", "Grams are the goal that survives price moves: a money target buys fewer grams if gold rises. Planning in grams, then pricing the remaining grams at today's gram price, shows both the weight you want and what it costs now."],
    ["Does the planner include making charges?", "No. It prices metal only, at the gram price you enter. If you buy worked jewellery, add the shop's making charge to your entered gram price so the plan matches what you will actually pay; bars and coins usually carry a smaller premium instead."],
  ],
  parasH: "Saving toward grams, not toward a moving price",
  paras: [
    "A savings goal stated in money quietly shrinks when gold rises: the same sum buys fewer grams than when you set it. Stating the goal in grams — the weight you actually want to hold — keeps the target fixed and lets the cost be the variable you re-price each month. That is why this planner asks for a target weight first and your gram price second, and why the scenario table shows the same goal at prices 10% and 20% either side of your figure.",
    "The monthly amount then becomes a pace, not a bet. Grams per month tells you how much metal each contribution adds at today's entered price; months needed tells you when the goal completes if nothing changes. When the price does change, only the pace changes — you can raise the monthly amount, extend the deadline, or accept a later finish, and the planner's required-monthly figure prices each of those choices before you commit to one.",
    "Two costs sit outside this arithmetic and should be added by hand: workmanship on jewellery, which is not recovered on resale, and the buy-back discount if you ever sell. A plan that ignores them is still useful for pacing, as long as you remember it prices metal, not the finished piece. Source: Radar Price database. This describes the calculation, not financial advice.",
  ],
  otherTool: "Gold karat & purity converter", otherHref: "karat-converter",
};

const savingsAr: SavingsStrings = {
  title: "مخطط هدف الادخار بالذهب",
  desc: "خطط لهدف ادخار بالذهب: الوزن المستهدف، وما تملكه الآن، وسعر الجرام الذي تدخله، ومبلغ شهري — لترى الأشهر اللازمة والجرامات شهريًا وسيناريوهات السعر. مجانًا وبدون تسجيل.",
  intro: "حدد وزنًا مستهدفًا، وأدخل سعر الجرام الذي تتوقع دفعه (من متجرك المحلي أو صفحة الذهب هنا)، لترى كم يستغرق مبلغ شهري للوصول إليه — أو ما المبلغ الشهري الذي يتطلبه موعد نهائي.",
  target: "الوزن المستهدف (جرام)", current: "ما تملكه الآن (جرام)",
  price: "سعر الجرام (رقمك أنت)", priceHint: "السعر الذي تدخله بعملتك — المخطط لا يستبدله أبدًا بسعر حي.",
  monthly: "المبلغ الشهري", monthsWanted: "أو الإنهاء خلال (أشهر)",
  remaining: "المتبقي شراؤه", remainingCost: "التكلفة بسعرك المدخل",
  months: "الأشهر اللازمة", gramsPerMonth: "جرامات شهريًا",
  requiredMonthly: "المبلغ الشهري المطلوب", done: "الهدف محقق بما تملكه الآن.",
  scenarioH: "لو اختلف سعر الجرام (سيناريوهات على رقمك، لا توقع)",
  colScenario: "السيناريو", colPrice: "سعر الجرام", colCost: "تكلفة المتبقي", colMonths: "الأشهر",
  note: "حساب على أرقام تدخلها أنت: يفترض بقاء سعر الجرام عند قيمتك المدخلة، ويتجاهل المصنعية والعلاوة وخصم الكسر (المستعمل) التي تختلف باختلاف المتجر والقطعة. أسعار الذهب تتحرك — راجع الخطة بسعر جرام حديث بدل معاملة عدد الأشهر كوعد.",
  faq: [
    ["كم يستغرق الادخار لشراء 50 جرام ذهب؟", "اقسم تكلفة المتبقي على مبلغك الشهري. مثال: 50 جرامًا بسعر مدخل 100 للجرام تكلف 5,000؛ وادخار 250 شهريًا يصل إليها في 20 شهرًا عند ذلك السعر. المخطط أعلاه يحسب ذلك بأرقامك ويعرض سيناريوهات سعر ±10% و±20%."],
    ["هل أخطط بالجرامات أم بالمال؟", "الجرامات هدف يصمد أمام تحرك السعر: الهدف المالي يشتري جرامات أقل إذا صعد الذهب. التخطيط بالجرامات ثم تسعير المتبقي بسعر جرام اليوم يعرض الوزن الذي تريده وتكلفته الآن معًا."],
    ["هل يشمل المخطط المصنعية؟", "لا. يسعّر المعدن فقط بسعر الجرام الذي تدخله. إذا اشتريت حليًا مشغولة فأضف مصنعية المتجر إلى سعر الجرام المدخل لتطابق الخطة ما ستدفعه فعلًا؛ أما السبائك والعملات فتحمل عادة علاوة أصغر بدلًا من ذلك."],
  ],
  parasH: "الادخار نحو جرامات، لا نحو سعر متحرك",
  paras: [
    "هدف ادخار معبَّر عنه بالمال ينكمش بصمت عندما يصعد الذهب: المبلغ نفسه يشتري جرامات أقل مما كان عند وضعه. التعبير عن الهدف بالجرامات — الوزن الذي تريد امتلاكه فعلًا — يبقي الهدف ثابتًا ويجعل التكلفة هي المتغير الذي تعيد تسعيره كل شهر. لهذا يطلب المخطط الوزن المستهدف أولًا وسعر الجرام ثانيًا، ويعرض جدول السيناريوهات الهدف نفسه بأسعار أعلى وأدنى من رقمك بنسبة 10% و20%.",
    "يصبح المبلغ الشهري عندها إيقاعًا لا رهانًا. الجرامات شهريًا تخبرك كم معدنًا تضيف كل دفعة بسعر اليوم المدخل، والأشهر اللازمة تخبرك متى يكتمل الهدف إذا لم يتغير شيء. وعندما يتغير السعر فعلًا يتغير الإيقاع وحده — يمكنك رفع المبلغ الشهري أو تمديد الموعد أو قبول إنهاء متأخر، ورقم المبلغ الشهري المطلوب في المخطط يسعّر كل خيار قبل أن تلتزم به.",
    "تكلفتان تقعان خارج هذا الحساب وتُضافان يدويًا: مصنعية الحلي التي لا تعود عند إعادة البيع، وخصم الكسر (المستعمل) إن بعت يومًا. خطة تتجاهلهما تظل مفيدة لضبط الإيقاع ما دمت تتذكر أنها تسعّر المعدن لا القطعة النهائية. المصدر: قاعدة بيانات رادار الأسعار. هذا وصف للحساب لا نصيحة مالية.",
  ],
  otherTool: "محول عيار الذهب والنقاء", otherHref: "karat-converter",
};

export const toolsStrings = (lang: string) => ({
  karat: lang === "ar" ? karatAr : karatEn,
  savings: lang === "ar" ? savingsAr : savingsEn,
});
