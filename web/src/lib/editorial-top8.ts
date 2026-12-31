// Editorial expansion (Phase 10 slice D + Phase 13 content gaps): en/ar
// already carry deep inline editorial in AssetPage.astro; this module
// adds es, fr, de, pt, hi, tr (top 8 with en/ar), then the next eight
// languages in catalogue order — ru, id, zh, ja, ko, vi, th, it — so
// 16/97 languages have an editorial section on every AssetPage view.
// Machine-translated from the
// en/ar editorial themes and FLAGGED for native review — figures are
// passed in from data already on the page, no provider is named, derived
// values are labelled, nothing here is advice.
export const EDITORIAL_TOP8_LANGS = ["es", "fr", "de", "pt", "hi", "tr", "ru", "id", "zh", "ja", "ko", "vi", "th", "it"] as const;
export type EditorialView = "asset" | "home" | "markets" | "rates" | "calc" | "compare";
export interface EditorialVars { cn: string; cur: string; a: string; u: string; up: number; down: number; priced: number }

type Piece = { head: string; paras: [string, string] };
const fill = (s: string, v: EditorialVars) =>
  s.replaceAll("{cn}", v.cn).replaceAll("{cur}", v.cur).replaceAll("{a}", v.a)
   .replaceAll("{u}", v.u).replaceAll("{up}", String(v.up))
   .replaceAll("{down}", String(v.down)).replaceAll("{priced}", String(v.priced));

const T: Record<string, Partial<Record<EditorialView | "tail" | "alert", Piece>>> = {
  es: {
    home: { head: "La página de {cn}: cómo se construye y cómo leerla", paras: [
      "Esta página es la puerta de {cn} a un sitio que cubre 215 países en 97 idiomas, con cada cifra en {cur} y en las unidades habituales aquí. El oro encabeza porque es la pregunta más frecuente, y la amplitud se lee primero: de {priced} activos principales con precio, {up} suben hoy y {down} bajan, así una mirada dice si el movimiento es una ola general o historias separadas.",
      "Cada cifra tiene dos capas: el precio global y el tipo de cambio de {cur}. Una cifra convertida desde el precio global es una estimación de referencia etiquetada; un precio local observado, donde lo hemos documentado, aparece con su fecha y nunca se mezcla con la estimación. Los precios son indicativos, pueden retrasarse y nada aquí es consejo de compra o venta. Fuente: base de datos de Radar Price."] },
    rates: { head: "Leer el tipo de cambio en {cn} sin que el margen te engañe", paras: [
      "La tabla muestra las monedas frente a {cur}. Es un tipo de referencia medio: el punto medio teórico entre compra y venta del mercado, no el tipo que te cotizará un banco o una casa de cambio. Cada contraparte añade su margen alrededor de ese punto — compra por debajo y vende por encima — y el tamaño del margen es lo que difiere entre lugares y montos.",
      "Cuida la dirección de la cotización: «un dólar = X {cur}» y su inversa son dos números para una misma cosa, y confundirlos invierte la conclusión. Compara siempre en el mismo momento: un tipo comparado con el de ayer mide el movimiento del mercado, no la calidad de la oferta de hoy. Fuente: base de datos de Radar Price."] },
    calc: { head: "Las calculadoras de oro: qué calculan y qué no", paras: [
      "Todas las calculadoras parten del mismo precio y de una cuenta simple: peso por fracción de pureza por precio de la unidad de oro puro. El quilate es una fracción aritmética: el oro de 21 quilates es 875 milésimas, así que cada gramo lleva 0,875 gramos de oro puro, y el de 18 lleva 0,75. Por eso el precio por gramo difiere entre quilates sin que ninguno esté «mal».",
      "El valor calculado es solo el metal puro: sin hechura, sin prima de lingote o moneda, sin margen del vendedor y sin descuento de recompra. Por eso lo que pagas en una tienda de {cn} diferirá de lo que ves aquí; la diferencia son partidas que nunca entraron en la cuenta. La calculadora de zakat calcula números, no una sentencia religiosa. Fuente: base de datos de Radar Price."] },
    compare: { head: "Leer una ratio entre dos activos: qué dice y qué oculta", paras: [
      "El valor de esta herramienta no es el número de ahora, sino la ratio en el tiempo. Una ratio cancela la moneda de la comparación, así ves la relación entre los dos activos limpia del movimiento del dólar o de {cur}. Cuando la ratio sube, el primer activo superó al segundo en términos relativos, aunque ambos hayan caído en dólares.",
      "Pero una ratio también oculta: una ratio plana puede ser dos activos subiendo o cayendo juntos, y una ratio en un extremo histórico no tiene por qué «volver» a su media. Compara el nivel de hoy con todo su rango histórico, no con tu memoria. Esto es una lectura descriptiva, no una señal de compra o venta. Fuente: base de datos de Radar Price."] },
    markets: { head: "El tablero de mercados en {cn}: leer el panorama completo", paras: [
      "Este tablero reúne {priced} activos principales con precio en {cur}. Lo primero que se lee no es un precio suelto, sino la amplitud: {up} activos suben hoy y {down} bajan. Una amplitud amplia en una dirección indica un motor común, como el dólar o el apetito por el riesgo; una división pareja indica historias propias de cada activo.",
      "Compara dentro de cada categoría antes que entre categorías, y recuerda que los porcentajes diarios no significan lo mismo: un 2% en una criptomoneda es un día ordinario, y un 2% en oro o en una moneda principal es un acontecimiento. Cada cifra en {cur} lleva dos movimientos: el global del activo y el de tu moneda. Fuente: base de datos de Radar Price."] },
    tail: { head: "Por qué {a} vive en una página global y cómo leer su precio", paras: [
      "{a} pertenece a nuestra cola larga: activos con una página global por idioma en lugar de una página por país. Es cobertura honesta, no pereza: crear una página de país sin precio local observado insinuaría un conocimiento local que no tenemos. El contexto aquí es {cn} y su moneda, {cur}, solo para mostrar la cifra en una unidad familiar; el precio por {u} es una conversión de referencia etiquetada.",
      "Muchos activos de la cola son mercados más estrechos o contratos con términos propios, así que un precio plano puede significar mercado cerrado o última operación antigua, no valor estable. Cuida la unidad antes que el número: un precio por {u} no se compara con otra unidad sin convertir. Fuente: base de datos de Radar Price."] },
    alert: { head: "Alerta de precio de {a}: elegir un umbral que no moleste ni se pierda", paras: [
      "Una buena alerta parte de la volatilidad del propio activo, no de un número deseado. Un umbral más cercano al precio actual que el movimiento de una semana ordinaria se disparará con el ruido diario hasta que lo ignores; uno inalcanzable nunca se disparará. Pon el umbral en un nivel que cambiaría tu decisión si se alcanza.",
      "Separa las direcciones: «por encima» importa si esperas vender o temes comprar más caro; «por debajo» importa si esperas comprar. Y recuerda que el umbral está en {cur} por {u}: si solo se mueve el tipo de cambio, la alerta puede dispararse sin que {a} se mueva globalmente. Una alerta es una señal para mirar, no una orden de actuar. Fuente: base de datos de Radar Price."] },
  },
  fr: {
    home: { head: "La page {cn} : comment elle est construite et comment la lire", paras: [
      "Cette page est la porte de {cn} vers un site couvrant 215 pays en 97 langues, chaque chiffre en {cur} et dans les unités habituelles ici. L'or vient d'abord car c'est la question la plus posée, et l'ampleur se lit en premier : sur {priced} actifs principaux cotés, {up} montent aujourd'hui et {down} baissent.",
      "Chaque chiffre a deux couches : le prix mondial et le taux de change de {cur}. Un chiffre converti depuis le prix mondial est une estimation de référence étiquetée ; un prix local observé, là où nous l'avons documenté, paraît avec sa date et n'est jamais mélangé à l'estimation. Les prix sont indicatifs, peuvent être différés, et rien ici n'est un conseil d'achat ou de vente. Source : base de données Radar Price."] },
    rates: { head: "Lire le taux de change en {cn} sans être trompé par la marge", paras: [
      "Le tableau montre les monnaies face à {cur}. C'est un taux de référence médian : le point milieu théorique entre achat et vente du marché, pas le taux qu'une banque ou un bureau de change vous cotera. Chaque contrepartie ajoute sa marge autour de ce point — elle achète en dessous et vend au-dessus — et c'est la taille de la marge qui diffère selon les lieux et les montants.",
      "Attention au sens de la cotation : « un dollar = X {cur} » et son inverse sont deux nombres pour une même chose, et les confondre inverse la conclusion. Comparez toujours au même instant : un taux comparé à celui d'hier mesure le mouvement du marché, pas la qualité de l'offre d'aujourd'hui. Source : base de données Radar Price."] },
    calc: { head: "Les calculateurs d'or : ce qu'ils calculent et ce qu'ils ne calculent pas", paras: [
      "Tous les calculateurs partent du même prix et d'un calcul simple : poids multiplié par la fraction de pureté multiplié par le prix de l'unité d'or pur. Le carat est une fraction arithmétique : l'or 21 carats vaut 875 millièmes, donc chaque gramme porte 0,875 gramme d'or pur, et le 18 carats en porte 0,75.",
      "La valeur calculée est celle du métal pur seul : sans façon, sans prime de lingot ou de pièce, sans marge du vendeur et sans décote de rachat. Ce que vous payez dans une boutique en {cn} différera donc de ce que vous voyez ici. Le calculateur de zakat calcule des nombres, pas une décision religieuse. Source : base de données Radar Price."] },
    compare: { head: "Lire un ratio entre deux actifs : ce qu'il dit et ce qu'il cache", paras: [
      "La vraie valeur de cet outil n'est pas le nombre affiché maintenant, mais le ratio dans le temps. Un ratio annule la monnaie dans la comparaison : vous voyez la relation entre les deux actifs, nette du mouvement du dollar ou de {cur}. Quand le ratio monte, le premier actif a surperformé le second en termes relatifs.",
      "Mais un ratio cache aussi : un ratio plat peut signifier deux actifs montant ou baissant ensemble, et un ratio à un extrême historique ne doit pas forcément « revenir » à sa moyenne. Comparez le niveau d'aujourd'hui à tout son historique, pas à votre mémoire. Lecture descriptive, pas un signal d'achat ou de vente. Source : base de données Radar Price."] },
    markets: { head: "Le tableau des marchés en {cn} : lire l'ensemble", paras: [
      "Ce tableau réunit {priced} actifs principaux cotés en {cur}. La première chose à lire n'est pas un prix isolé mais l'ampleur : {up} actifs montent aujourd'hui et {down} baissent. Une ampleur large dans un sens signale un moteur commun, comme le dollar ou l'appétit pour le risque.",
      "Comparez dans chaque catégorie avant de comparer entre catégories, et souvenez-vous que les pourcentages quotidiens n'ont pas le même sens : 2 % sur une cryptomonnaie est une journée ordinaire, 2 % sur l'or ou une grande monnaie est un événement. Chaque chiffre en {cur} porte deux mouvements : celui de l'actif et celui de votre monnaie. Source : base de données Radar Price."] },
    tail: { head: "Pourquoi {a} vit sur une page mondiale et comment lire son prix", paras: [
      "{a} appartient à notre longue traîne : des actifs avec une page mondiale par langue plutôt qu'une page par pays. C'est une couverture honnête : créer une page pays sans prix local observé insinuerait une connaissance locale que nous n'avons pas. Le contexte ici est {cn} et sa monnaie, {cur} ; le prix par {u} est une conversion de référence étiquetée.",
      "Beaucoup d'actifs de la traîne sont des marchés plus étroits ou des contrats aux termes propres : un prix plat peut signifier marché fermé ou dernière transaction ancienne, pas valeur stable. Attention à l'unité avant le nombre. Source : base de données Radar Price."] },
    alert: { head: "Alerte de prix {a} : choisir un seuil qui ne harcèle ni ne manque", paras: [
      "Une bonne alerte part de la volatilité de l'actif lui-même, pas d'un chiffre souhaité. Un seuil plus proche du prix actuel que le mouvement d'une semaine ordinaire se déclenchera sur le bruit quotidien jusqu'à être ignoré ; un seuil inatteignable ne se déclenchera jamais. Placez le seuil à un niveau qui changerait vraiment votre décision.",
      "Séparez les directions : « au-dessus » compte si vous attendez de vendre ou craignez d'acheter plus cher ; « en dessous » compte si vous attendez d'acheter. Le seuil est en {cur} par {u} : si seul le taux de change bouge, l'alerte peut se déclencher sans que {a} bouge mondialement. Une alerte est un signal pour regarder, pas un ordre d'agir. Source : base de données Radar Price."] },
  },
  de: {
    home: { head: "Die {cn}-Seite: wie sie gebaut ist und wie man sie liest", paras: [
      "Diese Seite ist das Tor von {cn} zu einer Website mit 215 Ländern in 97 Sprachen, jede Zahl in {cur} und in den hier üblichen Einheiten. Gold steht vorn, weil es die meistgestellte Frage ist, und zuerst liest man die Breite: Von {priced} bepreisten Kernwerten steigen heute {up} und {down} fallen.",
      "Jede Zahl hat zwei Schichten: den Weltpreis und den Wechselkurs von {cur}. Eine aus dem Weltpreis umgerechnete Zahl ist eine gekennzeichnete Referenzschätzung; ein beobachteter lokaler Preis erscheint, wo wir ihn dokumentiert haben, mit Datum und wird nie mit der Schätzung vermischt. Preise sind indikativ, können verzögert sein, und nichts hier ist Kauf- oder Verkaufsberatung. Quelle: Radar-Price-Datenbank."] },
    rates: { head: "Den Wechselkurs in {cn} lesen, ohne sich von der Marge täuschen zu lassen", paras: [
      "Die Tabelle zeigt Währungen gegenüber {cur}. Das ist ein Mittelkurs als Referenz: der theoretische Mittelpunkt zwischen Kauf- und Verkaufspreis des Marktes, nicht der Kurs, den eine Bank oder Wechselstube Ihnen nennt. Jede Gegenpartei legt ihre Marge um diesen Punkt — kauft darunter und verkauft darüber — und die Größe der Marge unterscheidet sich je nach Ort und Betrag.",
      "Achten Sie auf die Richtung der Notierung: „Ein Dollar = X {cur}“ und die Umkehrung sind zwei Zahlen für eine Sache; sie zu verwechseln kehrt die Schlussfolgerung um. Vergleichen Sie immer im selben Moment. Quelle: Radar-Price-Datenbank."] },
    calc: { head: "Die Goldrechner: was sie berechnen und was nicht", paras: [
      "Alle Rechner arbeiten mit demselben Preis und einer einfachen Rechnung: Gewicht mal Reinheitsanteil mal Preis der Einheit reinen Goldes. Karat ist ein Rechenbruch: 21-karätiges Gold hat 875 Tausendstel, jedes Gramm trägt also 0,875 Gramm reines Gold, 18-karätiges trägt 0,75.",
      "Der berechnete Wert ist nur das reine Metall: ohne Machlohn, ohne Barren- oder Münzaufschlag, ohne Händlermarge und ohne Rückkaufabschlag. Was Sie in einem Geschäft in {cn} zahlen, wird sich daher von dem hier Gezeigten unterscheiden. Der Zakat-Rechner berechnet Zahlen, keine religiöse Entscheidung. Quelle: Radar-Price-Datenbank."] },
    compare: { head: "Ein Verhältnis zweier Werte lesen: was es sagt und was es verbirgt", paras: [
      "Der eigentliche Wert dieses Werkzeugs ist nicht die jetzt gezeigte Zahl, sondern das Verhältnis über die Zeit. Ein Verhältnis kürzt die Währung aus dem Vergleich heraus: Sie sehen die Beziehung beider Werte bereinigt um die Bewegung des Dollars oder von {cur}. Steigt das Verhältnis, hat der erste Wert den zweiten relativ übertroffen.",
      "Aber ein Verhältnis verbirgt auch: Ein flaches Verhältnis kann zwei gemeinsam steigende oder fallende Werte bedeuten, und ein historisches Extrem muss nicht zu seinem Mittel zurückkehren. Vergleichen Sie das heutige Niveau mit der ganzen Historie, nicht mit Ihrer Erinnerung. Beschreibende Lesart, kein Kauf- oder Verkaufssignal. Quelle: Radar-Price-Datenbank."] },
    markets: { head: "Die Markttafel in {cn}: das ganze Bild lesen", paras: [
      "Diese Tafel versammelt {priced} bepreiste Kernwerte in {cur}. Zuerst liest man nicht einen einzelnen Preis, sondern die Breite: {up} Werte steigen heute, {down} fallen. Breite in eine Richtung bedeutet einen gemeinsamen Treiber wie den Dollar oder die Risikoneigung.",
      "Vergleichen Sie innerhalb einer Kategorie, bevor Sie zwischen Kategorien vergleichen, und denken Sie daran: Tagesprozente bedeuten nicht dasselbe — 2 % bei einer Kryptowährung ist ein gewöhnlicher Tag, 2 % bei Gold oder einer Hauptwährung ein Ereignis. Jede Zahl in {cur} trägt zwei Bewegungen: die des Werts und die Ihrer Währung. Quelle: Radar-Price-Datenbank."] },
    tail: { head: "Warum {a} auf einer Weltseite lebt und wie man den Preis liest", paras: [
      "{a} gehört zu unserem langen Schwanz: Werte mit einer Weltseite je Sprache statt einer Seite je Land. Das ist ehrliche Abdeckung: Eine Länderseite ohne beobachteten lokalen Preis würde lokales Wissen vortäuschen, das wir nicht haben. Der Kontext hier ist {cn} mit {cur}; der Preis je {u} ist eine gekennzeichnete Referenzumrechnung.",
      "Viele Schwanzwerte sind engere Märkte oder Kontrakte mit eigenen Bedingungen: Ein flacher Preis kann geschlossenen Markt oder alten letzten Handel bedeuten, nicht stabilen Wert. Achten Sie auf die Einheit vor der Zahl. Quelle: Radar-Price-Datenbank."] },
    alert: { head: "Preisalarm für {a}: eine Schwelle wählen, die weder nervt noch verfehlt", paras: [
      "Ein guter Alarm beginnt bei der Schwankung des Werts selbst, nicht bei einer Wunschzahl. Eine Schwelle näher am aktuellen Preis als eine gewöhnliche Wochenbewegung löst auf Tagesrauschen aus, bis Sie sie ignorieren; eine unerreichbare löst nie aus. Setzen Sie die Schwelle dorthin, wo sie Ihre Entscheidung wirklich ändern würde.",
      "Trennen Sie die Richtungen: „Darüber“ zählt, wenn Sie verkaufen wollen oder teureren Kauf fürchten; „darunter“ zählt, wenn Sie kaufen wollen. Die Schwelle gilt in {cur} je {u}: Bewegt sich nur der Wechselkurs, kann der Alarm auslösen, ohne dass {a} sich weltweit bewegt. Ein Alarm ist ein Signal zum Hinsehen, kein Handlungsbefehl. Quelle: Radar-Price-Datenbank."] },
  },
  pt: {
    home: { head: "A página de {cn}: como é construída e como lê-la", paras: [
      "Esta página é a porta de {cn} para um site com 215 países em 97 idiomas, cada número em {cur} e nas unidades habituais aqui. O ouro vem primeiro porque é a pergunta mais feita, e a amplitude lê-se primeiro: de {priced} ativos principais com preço, {up} sobem hoje e {down} caem.",
      "Cada número tem duas camadas: o preço global e a taxa de câmbio de {cur}. Um número convertido do preço global é uma estimativa de referência rotulada; um preço local observado, onde o documentámos, aparece com a data e nunca se mistura com a estimativa. Os preços são indicativos, podem atrasar-se e nada aqui é conselho de compra ou venda. Fonte: base de dados Radar Price."] },
    rates: { head: "Ler a taxa de câmbio em {cn} sem ser enganado pela margem", paras: [
      "A tabela mostra moedas face a {cur}. É uma taxa de referência média: o ponto médio teórico entre compra e venda do mercado, não a taxa que um banco ou casa de câmbio lhe cotará. Cada contraparte acrescenta a sua margem em volta desse ponto — compra abaixo e vende acima — e o tamanho da margem é o que difere entre lugares e montantes.",
      "Cuidado com a direção da cotação: «um dólar = X {cur}» e o seu inverso são dois números para uma só coisa, e confundi-los inverte a conclusão. Compare sempre no mesmo momento. Fonte: base de dados Radar Price."] },
    calc: { head: "As calculadoras de ouro: o que calculam e o que não calculam", paras: [
      "Todas as calculadoras partem do mesmo preço e de uma conta simples: peso vezes fração de pureza vezes preço da unidade de ouro puro. O quilate é uma fração aritmética: ouro de 21 quilates tem 875 milésimos, logo cada grama carrega 0,875 gramas de ouro puro, e o de 18 carrega 0,75.",
      "O valor calculado é só o metal puro: sem feitio, sem prémio de barra ou moeda, sem margem do vendedor e sem desconto de recompra. O que paga numa loja em {cn} diferirá do que vê aqui. A calculadora de zakat calcula números, não uma decisão religiosa. Fonte: base de dados Radar Price."] },
    compare: { head: "Ler uma razão entre dois ativos: o que diz e o que esconde", paras: [
      "O valor real desta ferramenta não é o número de agora, mas a razão ao longo do tempo. Uma razão cancela a moeda da comparação: vê a relação entre os dois ativos limpa do movimento do dólar ou de {cur}. Quando a razão sobe, o primeiro ativo superou o segundo em termos relativos.",
      "Mas uma razão também esconde: uma razão plana pode ser dois ativos a subir ou a cair juntos, e um extremo histórico não tem de «voltar» à média. Compare o nível de hoje com todo o seu histórico, não com a sua memória. Leitura descritiva, não sinal de compra ou venda. Fonte: base de dados Radar Price."] },
    markets: { head: "O quadro de mercados em {cn}: ler o panorama completo", paras: [
      "Este quadro reúne {priced} ativos principais com preço em {cur}. O primeiro a ler não é um preço isolado, mas a amplitude: {up} ativos sobem hoje e {down} caem. Amplitude larga numa direção indica um motor comum, como o dólar ou o apetite pelo risco.",
      "Compare dentro de cada categoria antes de comparar entre categorias, e lembre-se de que percentagens diárias não significam o mesmo: 2% numa criptomoeda é um dia comum, 2% no ouro ou numa moeda principal é um acontecimento. Cada número em {cur} carrega dois movimentos: o do ativo e o da sua moeda. Fonte: base de dados Radar Price."] },
    tail: { head: "Porque {a} vive numa página global e como ler o seu preço", paras: [
      "{a} pertence à nossa cauda longa: ativos com uma página global por idioma em vez de uma página por país. É cobertura honesta: criar uma página de país sem preço local observado insinuaria conhecimento local que não temos. O contexto aqui é {cn} e a sua moeda, {cur}; o preço por {u} é uma conversão de referência rotulada.",
      "Muitos ativos da cauda são mercados mais estreitos ou contratos com termos próprios: um preço plano pode significar mercado fechado ou última negociação antiga, não valor estável. Atenção à unidade antes do número. Fonte: base de dados Radar Price."] },
    alert: { head: "Alerta de preço de {a}: escolher um limiar que não incomode nem falhe", paras: [
      "Um bom alerta parte da volatilidade do próprio ativo, não de um número desejado. Um limiar mais perto do preço atual do que o movimento de uma semana comum disparará com o ruído diário até ser ignorado; um inatingível nunca disparará. Ponha o limiar num nível que mudaria mesmo a sua decisão.",
      "Separe as direções: «acima» importa se espera vender ou teme comprar mais caro; «abaixo» importa se espera comprar. O limiar está em {cur} por {u}: se só a taxa de câmbio se mover, o alerta pode disparar sem {a} se mover globalmente. Um alerta é um sinal para olhar, não uma ordem para agir. Fonte: base de dados Radar Price."] },
  },
  hi: {
    home: { head: "{cn} पृष्ठ: यह कैसे बना है और इसे कैसे पढ़ें", paras: [
      "यह पृष्ठ {cn} का द्वार है एक ऐसी साइट की ओर जो 97 भाषाओं में 215 देशों को कवर करती है, हर आंकड़ा {cur} में और यहाँ की प्रचलित इकाइयों में। सोना सबसे पहले है क्योंकि यही सबसे अधिक पूछा जाने वाला प्रश्न है, और पहले विस्तार पढ़ा जाता है: मूल्य वाले {priced} मुख्य परिसंपत्तियों में से आज {up} ऊपर हैं और {down} नीचे।",
      "हर आंकड़े की दो परतें हैं: वैश्विक मूल्य और {cur} की विनिमय दर। वैश्विक मूल्य से परिवर्तित आंकड़ा एक लेबल किया गया संदर्भ अनुमान है; देखा गया स्थानीय मूल्य, जहाँ हमने उसे दर्ज किया है, अपनी तारीख के साथ आता है और अनुमान में कभी नहीं मिलाया जाता। मूल्य संकेतात्मक हैं, देर हो सकती है, और यहाँ कुछ भी खरीद या बिक्री की सलाह नहीं है। स्रोत: Radar Price डेटाबेस।"] },
    rates: { head: "{cn} में विनिमय दर पढ़ें, मार्जिन से धोखा खाए बिना", paras: [
      "तालिका {cur} के सामने मुद्राएँ दिखाती है। यह एक मध्य संदर्भ दर है: बाजार के क्रय और विक्रय मूल्यों का सैद्धांतिक मध्यबिंदु, वह दर नहीं जो कोई बैंक या विनिमय कार्यालय आपको देगा। हर पक्ष उस बिंदु के आसपास अपना मार्जिन जोड़ता है — नीचे खरीदता है और ऊपर बेचता है — और मार्जिन का आकार ही स्थान और राशि के अनुसार बदलता है।",
      "उद्धरण की दिशा का ध्यान रखें: «एक डॉलर = X {cur}» और उसका उल्टा एक ही चीज़ के दो आंकड़े हैं, और उन्हें भ्रमित करना निष्कर्ष उलट देता है। हमेशा एक ही क्षण में तुलना करें। स्रोत: Radar Price डेटाबेस।"] },
    calc: { head: "सोने के कैलकुलेटर: वे क्या गणना करते हैं और क्या नहीं", paras: [
      "सभी कैलकुलेटर एक ही मूल्य और एक सरल गणना से चलते हैं: वजन गुणा शुद्धता अंश गुणा शुद्ध सोने की इकाई का मूल्य। कैरेट एक अंकगणितीय अंश है: 21 कैरेट सोना 875 प्रति हज़ार है, इसलिए हर ग्राम में 0.875 ग्राम शुद्ध सोना है, और 18 कैरेट में 0.75 है।",
      "गणना किया गया मूल्य केवल शुद्ध धातु का है: बिना मज़दूरी, बिना बार या सिक्का प्रीमियम, बिना विक्रेता मार्जिन और बिना पुनर्खरीद छूट। इसलिए {cn} की दुकान में आप जो देंगे वह यहाँ दिखने वाले से अलग होगा। ज़कात कैलकुलेटर संख्याएँ गणना करता है, धार्मिक निर्णय नहीं। स्रोत: Radar Price डेटाबेस।"] },
    compare: { head: "दो परिसंपत्तियों का अनुपात पढ़ें: यह क्या कहता है और क्या छिपाता है", paras: [
      "इस उपकरण का असली मूल्य अभी दिखने वाला आंकड़ा नहीं, बल्कि समय के साथ अनुपात है। अनुपात तुलना से मुद्रा को हटा देता है: आप दोनों परिसंपत्तियों का संबंध डॉलर या {cur} की चाल से साफ़ देखते हैं। जब अनुपात बढ़ता है, पहली परिसंपत्ति ने सापेक्ष रूप से दूसरी को पीछे छोड़ा।",
      "लेकिन अनुपात छिपाता भी है: सपाट अनुपात का अर्थ दो परिसंपत्तियों का साथ बढ़ना या गिरना हो सकता है, और ऐतिहासिक चरम का अपने औसत पर «लौटना» ज़रूरी नहीं। आज के स्तर की तुलना उसके पूरे इतिहास से करें, अपनी स्मृति से नहीं। यह वर्णनात्मक पठन है, खरीद या बिक्री का संकेत नहीं। स्रोत: Radar Price डेटाबेस।"] },
    markets: { head: "{cn} में बाज़ार बोर्ड: पूरी तस्वीर पढ़ें", paras: [
      "यह बोर्ड {cur} में मूल्य वाली {priced} मुख्य परिसंपत्तियों को इकट्ठा करता है। पहले कोई एक मूल्य नहीं, विस्तार पढ़ा जाता है: आज {up} परिसंपत्तियाँ ऊपर हैं और {down} नीचे। एक दिशा में चौड़ा विस्तार एक साझा चालक दर्शाता है, जैसे डॉलर या जोखिम की भूख।",
      "श्रेणियों के बीच तुलना से पहले श्रेणी के भीतर तुलना करें, और याद रखें कि दैनिक प्रतिशतों का अर्थ एक जैसा नहीं: क्रिप्टो में 2% साधारण दिन है, सोने या मुख्य मुद्रा में 2% घटना है। {cur} का हर आंकड़ा दो चालें लिए है: परिसंपत्ति की और आपकी मुद्रा की। स्रोत: Radar Price डेटाबेस।"] },
    tail: { head: "{a} वैश्विक पृष्ठ पर क्यों है और इसका मूल्य कैसे पढ़ें", paras: [
      "{a} हमारी लंबी पूंछ में है: प्रति देश पृष्ठ के बजाय प्रति भाषा एक वैश्विक पृष्ठ वाली परिसंपत्तियाँ। यह ईमानदार कवरेज है: देखा गया स्थानीय मूल्य न होने पर देश पृष्ठ बनाना वह स्थानीय ज्ञान जताएगा जो हमारे पास नहीं। यहाँ संदर्भ {cn} और उसकी मुद्रा {cur} है; प्रति {u} मूल्य एक लेबल किया गया संदर्भ रूपांतरण है।",
      "पूंछ की कई परिसंपत्तियाँ संकरे बाज़ार या अपनी शर्तों वाले अनुबंध हैं: सपाट मूल्य का अर्थ बंद बाज़ार या पुराना अंतिम सौदा हो सकता है, स्थिर मूल्य नहीं। आंकड़े से पहले इकाई का ध्यान रखें। स्रोत: Radar Price डेटाबेस।"] },
    alert: { head: "{a} मूल्य अलर्ट: ऐसी सीमा चुनें जो न परेशान करे न चूके", paras: [
      "अच्छा अलर्ट परिसंपत्ति की अपनी अस्थिरता से शुरू होता है, इच्छित आंकड़े से नहीं। साधारण सप्ताह की चाल से वर्तमान मूल्य के अधिक निकट सीमा रोज़ के शोर पर बजेगी जब तक आप उसे अनदेखा न करें; अप्राप्य सीमा कभी नहीं बजेगी। सीमा वहाँ रखें जहाँ वह सचमुच आपका निर्णय बदले।",
      "दिशाएँ अलग रखें: «ऊपर» तब मायने रखता है जब आप बेचने की प्रतीक्षा करें या महंगी खरीद से डरें; «नीचे» तब जब आप खरीदने की प्रतीक्षा करें। सीमा प्रति {u} {cur} में है: केवल विनिमय दर चले तो अलर्ट बज सकता है बिना {a} के वैश्विक रूप से चले। अलर्ट देखने का संकेत है, कार्य का आदेश नहीं। स्रोत: Radar Price डेटाबेस।"] },
  },
  tr: {
    home: { head: "{cn} sayfası: nasıl kurulur ve nasıl okunur", paras: [
      "Bu sayfa, 97 dilde 215 ülkeyi kapsayan bir siteye {cn} kapısıdır; her rakam {cur} cinsinden ve burada alışılmış birimlerdedir. Altın öndedir çünkü en çok sorulan sorudur ve önce genişlik okunur: fiyatı olan {priced} ana varlıktan bugün {up} tanesi yukarıda, {down} tanesi aşağıdadır.",
      "Her rakamın iki katmanı vardır: küresel fiyat ve {cur} döviz kuru. Küresel fiyattan çevrilen rakam etiketli bir referans tahminidir; gözlenen yerel fiyat, belgelediğimiz yerde, tarihiyle görünür ve tahminle asla karıştırılmaz. Fiyatlar gösterge niteliğindedir, gecikebilir ve buradaki hiçbir şey alım ya da satım tavsiyesi değildir. Kaynak: Radar Price veritabanı."] },
    rates: { head: "{cn} döviz kurunu marjın kandırmasına izin vermeden okumak", paras: [
      "Tablo, para birimlerini {cur} karşısında gösterir. Bu bir orta referans kurdur: piyasanın alış ve satış fiyatlarının teorik orta noktası, bir bankanın ya da döviz bürosunun size vereceği kur değildir. Her karşı taraf o noktanın çevresine marjını ekler — altından alır, üstünden satar — ve yerden yere, tutardan tutara değişen şey marjın büyüklüğüdür.",
      "Kotasyon yönüne dikkat edin: «bir dolar = X {cur}» ile tersi aynı şeyin iki rakamıdır ve karıştırmak sonucu tersine çevirir. Her zaman aynı anda karşılaştırın. Kaynak: Radar Price veritabanı."] },
    calc: { head: "Altın hesaplayıcıları: neyi hesaplar, neyi hesaplamaz", paras: [
      "Bütün hesaplayıcılar aynı fiyattan ve basit bir hesaptan çalışır: ağırlık çarpı saflık kesri çarpı saf altın biriminin fiyatı. Ayar aritmetik bir kesirdir: 21 ayar altın binde 875'tir, yani her gramı 0,875 gram saf altın taşır; 18 ayar 0,75 taşır.",
      "Hesaplanan değer yalnızca saf metalindir: işçilik yok, külçe ya da sikke primi yok, satıcı marjı yok, geri alım iskontosu yok. {cn} bir dükkânda ödeyeceğiniz bu yüzden burada gördüğünüzden farklı olacaktır. Zekât hesaplayıcısı sayıları hesaplar, dinî hüküm vermez. Kaynak: Radar Price veritabanı."] },
    compare: { head: "İki varlık arasındaki oranı okumak: ne söyler, ne gizler", paras: [
      "Bu aracın gerçek değeri şimdi gösterilen rakam değil, zaman içindeki orandır. Oran, karşılaştırmadan para birimini siler: iki varlığın ilişkisini doların ya da {cur} hareketinden arınmış görürsünüz. Oran yükseldiğinde ilk varlık ikinciyi göreli olarak geride bırakmıştır.",
      "Ama oran gizler de: düz bir oran iki varlığın birlikte yükselmesi ya da düşmesi olabilir ve tarihî bir uç, ortalamasına «dönmek» zorunda değildir. Bugünkü düzeyi hafızanızla değil bütün tarihçesiyle karşılaştırın. Bu betimleyici bir okumadır, alım ya da satım sinyali değildir. Kaynak: Radar Price veritabanı."] },
    markets: { head: "{cn} piyasalar tablosu: bütün resmi okumak", paras: [
      "Bu tablo, {cur} cinsinden fiyatı olan {priced} ana varlığı toplar. Önce tek bir fiyat değil genişlik okunur: bugün {up} varlık yukarıda, {down} varlık aşağıdadır. Bir yönde geniş genişlik, dolar ya da risk iştahı gibi ortak bir sürücüye işaret eder.",
      "Kategoriler arası karşılaştırmadan önce kategori içinde karşılaştırın ve günlük yüzdelerin aynı anlama gelmediğini unutmayın: bir kripto parada %2 sıradan bir gündür, altında ya da ana para biriminde %2 bir olaydır. {cur} cinsinden her rakam iki hareket taşır: varlığınki ve paranızınki. Kaynak: Radar Price veritabanı."] },
    tail: { head: "{a} neden küresel bir sayfada yaşar ve fiyatı nasıl okunur", paras: [
      "{a} uzun kuyruğumuza aittir: ülke başına sayfa yerine dil başına tek küresel sayfası olan varlıklar. Bu dürüst kapsamdır: gözlenen yerel fiyat olmadan ülke sayfası kurmak, sahip olmadığımız yerel bilgiyi ima ederdi. Buradaki bağlam {cn} ve parası {cur}; {u} başına fiyat etiketli bir referans çevrimidir.",
      "Kuyruk varlıklarının çoğu daha dar piyasalar ya da kendi şartları olan sözleşmelerdir: düz bir fiyat, kapalı piyasa ya da eski son işlem demek olabilir, istikrarlı değer değil. Rakamdan önce birime dikkat edin. Kaynak: Radar Price veritabanı."] },
    alert: { head: "{a} fiyat alarmı: ne rahatsız eden ne kaçıran bir eşik seçmek", paras: [
      "İyi bir alarm, istenen bir rakamdan değil varlığın kendi oynaklığından başlar. Sıradan bir haftalık hareketten güncel fiyata daha yakın bir eşik, siz görmezden gelene dek günlük gürültüyle çalar; ulaşılamaz bir eşik hiç çalmaz. Eşiği, ulaşıldığında kararınızı gerçekten değiştirecek düzeye koyun.",
      "Yönleri ayırın: «üstünde», satmayı bekliyorsanız ya da pahalı alımdan korkuyorsanız önemlidir; «altında», almayı bekliyorsanız önemlidir. Eşik {u} başına {cur} cinsindendir: yalnızca döviz kuru hareket ederse alarm, {a} küresel olarak hareket etmeden çalabilir. Alarm bakma işaretidir, eylem emri değildir. Kaynak: Radar Price veritabanı."] },
  },
  ru: {
    home: { head: "Страница {cn}: как она устроена и как её читать", paras: [
      "Эта страница — вход {cn} на сайт, охватывающий 215 стран на 97 языках; каждая цифра в {cur} и в привычных здесь единицах. Золото впереди, потому что это самый частый вопрос, а сначала читается широта: из {priced} основных активов с ценой сегодня {up} растут и {down} падают.",
      "У каждой цифры два слоя: мировая цена и курс {cur}. Цифра, пересчитанная из мировой цены, — помеченная справочная оценка; наблюдённая местная цена, где мы её задокументировали, показана с датой и никогда не смешивается с оценкой. Цены индикативны, могут запаздывать, и ничто здесь не совет покупать или продавать. Источник: база данных Radar Price."] },
    rates: { head: "Читать курс валюты в {cn}, не давая марже обмануть себя", paras: [
      "Таблица показывает валюты к {cur}. Это средний справочный курс: теоретическая середина между покупкой и продажей на рынке, а не курс, который назовёт банк или обменник. Каждый контрагент добавляет свою маржу вокруг этой точки — покупает ниже и продаёт выше, — и размер маржи различается по местам и суммам.",
      "Следите за направлением котировки: «один доллар = X {cur}» и обратная величина — два числа об одном и том же, и их путаница переворачивает вывод. Сравнивайте всегда в один момент. Источник: база данных Radar Price."] },
    calc: { head: "Калькуляторы золота: что они считают и чего не считают", paras: [
      "Все калькуляторы работают от одной цены и простого расчёта: вес, умноженный на долю чистоты и на цену единицы чистого золота. Карат — арифметическая дробь: золото 21 карат — 875 тысячных, каждый грамм несёт 0,875 грамма чистого золота, а 18 карат — 0,75.",
      "Рассчитанная стоимость — только чистый металл: без работы ювелира, без премии слитка или монеты, без маржи продавца и без скидки обратного выкупа. Поэтому цена в магазине {cn} будет отличаться от показанной здесь. Калькулятор закята считает числа, а не религиозное решение. Источник: база данных Radar Price."] },
    compare: { head: "Читать соотношение двух активов: что оно говорит и что скрывает", paras: [
      "Настоящая ценность инструмента — не цифра сейчас, а соотношение во времени. Соотношение убирает валюту из сравнения: вы видите связь двух активов, очищенную от движения доллара или {cur}. Когда соотношение растёт, первый актив обошёл второй в относительном выражении.",
      "Но соотношение и скрывает: плоское соотношение может означать совместный рост или падение, а исторический экстремум не обязан «возвращаться» к среднему. Сравнивайте сегодняшний уровень со всей историей, а не с памятью. Это описательное чтение, а не сигнал к покупке или продаже. Источник: база данных Radar Price."] },
    markets: { head: "Таблица рынков {cn}: читать всю картину", paras: [
      "Эта таблица собирает {priced} основных активов с ценой в {cur}. Сначала читается не отдельная цена, а широта: сегодня {up} активов растут и {down} падают. Широта в одну сторону указывает на общий драйвер, например доллар или аппетит к риску.",
      "Сравнивайте внутри категории раньше, чем между категориями, и помните: дневные проценты значат разное — 2% у криптовалюты обычный день, 2% у золота или главной валюты событие. Каждая цифра в {cur} несёт два движения: актива и вашей валюты. Источник: база данных Radar Price."] },
    tail: { head: "Почему {a} живёт на мировой странице и как читать его цену", paras: [
      "{a} относится к нашему длинному хвосту: активы с одной мировой страницей на язык вместо страницы на страну. Это честное покрытие: страница страны без наблюдённой местной цены намекала бы на местное знание, которого у нас нет. Контекст здесь — {cn} и его валюта {cur}; цена за {u} — помеченный справочный пересчёт.",
      "Многие хвостовые активы — более узкие рынки или контракты со своими условиями: плоская цена может означать закрытый рынок или старую последнюю сделку, а не стабильную стоимость. Следите за единицей раньше цифры. Источник: база данных Radar Price."] },
    alert: { head: "Оповещение о цене {a}: порог, который не раздражает и не пропускает", paras: [
      "Хорошее оповещение начинается с собственной волатильности актива, а не с желаемой цифры. Порог ближе к текущей цене, чем обычное недельное движение, будет срабатывать на дневном шуме, пока вы не перестанете его замечать; недостижимый не сработает никогда. Ставьте порог там, где он действительно изменил бы ваше решение.",
      "Разделяйте направления: «выше» важно, если вы ждёте продажи или боитесь купить дороже; «ниже» — если ждёте покупки. Порог задан в {cur} за {u}: если движется только курс валюты, оповещение может сработать без мирового движения {a}. Оповещение — сигнал посмотреть, а не приказ действовать. Источник: база данных Radar Price."] },
  },
  id: {
    home: { head: "Halaman {cn}: bagaimana dibangun dan cara membacanya", paras: [
      "Halaman ini adalah pintu {cn} ke situs yang mencakup 215 negara dalam 97 bahasa, setiap angka dalam {cur} dan satuan yang lazim di sini. Emas di depan karena pertanyaan paling sering, dan yang dibaca pertama adalah keluasan: dari {priced} aset utama berharga, {up} naik hari ini dan {down} turun.",
      "Setiap angka punya dua lapis: harga global dan kurs {cur}. Angka yang dikonversi dari harga global adalah estimasi referensi berlabel; harga lokal teramati, di mana kami mendokumentasikannya, tampil dengan tanggalnya dan tidak pernah dicampur dengan estimasi. Harga bersifat indikatif, dapat tertunda, dan tidak ada di sini nasihat beli atau jual. Sumber: basis data Radar Price."] },
    rates: { head: "Membaca kurs di {cn} tanpa ditipu margin", paras: [
      "Tabel menunjukkan mata uang terhadap {cur}. Ini kurs referensi tengah: titik tengah teoretis antara beli dan jual pasar, bukan kurs yang akan dikutip bank atau penukaran uang. Setiap pihak menambahkan marginnya di sekitar titik itu — membeli di bawah dan menjual di atas — dan besar margin itulah yang berbeda antar tempat dan jumlah.",
      "Perhatikan arah kuotasi: «satu dolar = X {cur}» dan kebalikannya adalah dua angka untuk hal yang sama, dan mencampurnya membalik kesimpulan. Selalu bandingkan pada saat yang sama. Sumber: basis data Radar Price."] },
    calc: { head: "Kalkulator emas: apa yang dihitung dan tidak dihitung", paras: [
      "Semua kalkulator bekerja dari harga yang sama dan hitungan sederhana: berat dikali fraksi kemurnian dikali harga satuan emas murni. Karat adalah fraksi aritmetika: emas 21 karat adalah 875 per seribu, jadi setiap gram membawa 0,875 gram emas murni, dan 18 karat membawa 0,75.",
      "Nilai terhitung hanyalah logam murni: tanpa ongkos pembuatan, tanpa premi batangan atau koin, tanpa margin penjual dan tanpa potongan pembelian kembali. Karena itu harga di toko {cn} akan berbeda dari yang terlihat di sini. Kalkulator zakat menghitung angka, bukan keputusan agama. Sumber: basis data Radar Price."] },
    compare: { head: "Membaca rasio dua aset: apa yang dikatakan dan disembunyikan", paras: [
      "Nilai sebenarnya alat ini bukan angka sekarang, melainkan rasio sepanjang waktu. Rasio menghapus mata uang dari perbandingan: Anda melihat hubungan kedua aset bersih dari gerakan dolar atau {cur}. Saat rasio naik, aset pertama mengungguli kedua secara relatif.",
      "Tetapi rasio juga menyembunyikan: rasio datar bisa berarti keduanya naik atau turun bersama, dan ekstrem historis tidak harus «kembali» ke rata-ratanya. Bandingkan level hari ini dengan seluruh riwayatnya, bukan ingatan Anda. Ini pembacaan deskriptif, bukan sinyal beli atau jual. Sumber: basis data Radar Price."] },
    markets: { head: "Papan pasar {cn}: membaca gambaran utuh", paras: [
      "Papan ini mengumpulkan {priced} aset utama berharga dalam {cur}. Yang dibaca pertama bukan harga tunggal, melainkan keluasan: {up} aset naik hari ini dan {down} turun. Keluasan lebar ke satu arah menandakan penggerak bersama, seperti dolar atau selera risiko.",
      "Bandingkan di dalam kategori sebelum antar kategori, dan ingat persentase harian tidak berarti sama: 2% pada kripto adalah hari biasa, 2% pada emas atau mata uang utama adalah peristiwa. Setiap angka dalam {cur} membawa dua gerakan: asetnya dan mata uang Anda. Sumber: basis data Radar Price."] },
    tail: { head: "Mengapa {a} tinggal di halaman global dan cara membaca harganya", paras: [
      "{a} termasuk ekor panjang kami: aset dengan satu halaman global per bahasa, bukan per negara. Ini cakupan jujur: halaman negara tanpa harga lokal teramati akan menyiratkan pengetahuan lokal yang tidak kami miliki. Konteks di sini adalah {cn} dan mata uangnya, {cur}; harga per {u} adalah konversi referensi berlabel.",
      "Banyak aset ekor adalah pasar lebih sempit atau kontrak dengan syarat sendiri: harga datar bisa berarti pasar tutup atau transaksi terakhir lama, bukan nilai stabil. Perhatikan satuan sebelum angka. Sumber: basis data Radar Price."] },
    alert: { head: "Peringatan harga {a}: memilih ambang yang tidak mengganggu dan tidak terlewat", paras: [
      "Peringatan yang baik berangkat dari volatilitas aset itu sendiri, bukan angka yang diinginkan. Ambang lebih dekat ke harga kini daripada gerakan seminggu biasa akan berbunyi pada kebisingan harian sampai Anda mengabaikannya; ambang tak terjangkau tidak akan pernah berbunyi. Letakkan ambang di level yang benar-benar mengubah keputusan Anda.",
      "Pisahkan arah: «di atas» penting jika Anda menunggu menjual atau takut membeli lebih mahal; «di bawah» penting jika menunggu membeli. Ambang dalam {cur} per {u}: jika hanya kurs yang bergerak, peringatan bisa berbunyi tanpa {a} bergerak global. Peringatan adalah tanda untuk melihat, bukan perintah bertindak. Sumber: basis data Radar Price."] },
  },
  zh: {
    home: { head: "{cn}页面：如何构建、如何阅读", paras: [
      "本页是{cn}进入一个覆盖215个国家、97种语言的网站的门户，每个数字都以{cur}和当地常用单位显示。黄金排在最前，因为这是最常被问到的问题；先读的是广度：{priced}个有价格的主要资产中，今天{up}个上涨、{down}个下跌。",
      "每个数字有两层：全球价格和{cur}汇率。由全球价格换算的数字是标注的参考估计；我们记录到的本地观察价格会带日期显示，绝不与估计混合。价格仅供参考，可能延迟，这里没有任何内容构成买卖建议。来源：Radar Price数据库。"] },
    rates: { head: "在{cn}读汇率，不被点差欺骗", paras: [
      "该表显示各货币对{cur}的汇率。这是中间参考汇率：市场买入与卖出之间的理论中点，而不是银行或兑换店会报给您的汇率。每个交易方都在该点周围加上自己的点差——在下方买入、在上方卖出——点差大小因地点和金额而异。",
      "注意报价方向：「一美元 = X {cur}」与其倒数是同一件事的两个数字，混淆它们会颠倒结论。始终在同一时刻比较。来源：Radar Price数据库。"] },
    calc: { head: "黄金计算器：算什么、不算什么", paras: [
      "所有计算器都基于同一价格和简单算式：重量乘以纯度分数，再乘以纯金单位价格。克拉是算术分数：21克拉黄金为千分之875，每克含0.875克纯金；18克拉含0.75克。",
      "计算出的价值仅为纯金属：不含工费、不含金条或金币溢价、不含卖家利润、不含回购折扣。因此{cn}商店的价格会与这里显示的不同。天课计算器计算数字，不作宗教裁决。来源：Radar Price数据库。"] },
    compare: { head: "读两个资产的比率：它说什么、藏什么", paras: [
      "这个工具的真正价值不是现在的数字，而是比率随时间的变化。比率消除了比较中的货币：您看到两个资产的关系，不受美元或{cur}波动干扰。比率上升时，第一个资产相对跑赢第二个。",
      "但比率也会隐藏：平坦的比率可能意味着两者同涨或同跌，历史极值也不必「回归」均值。将今天的水平与完整历史比较，而不是与记忆比较。这是描述性解读，不是买卖信号。来源：Radar Price数据库。"] },
    markets: { head: "{cn}市场看板：读懂全景", paras: [
      "该看板汇集{priced}个以{cur}计价的主要资产。先读的不是单个价格，而是广度：今天{up}个资产上涨、{down}个下跌。单方向的宽广度表明共同驱动因素，如美元或风险偏好。",
      "先在类别内比较，再跨类别比较；记住每日百分比含义不同：加密货币2%是普通一天，黄金或主要货币2%是事件。{cur}的每个数字都包含两种波动：资产的和您货币的。来源：Radar Price数据库。"] },
    tail: { head: "为什么{a}在全球页面上、如何读它的价格", paras: [
      "{a}属于我们的长尾：每种语言一个全球页面，而不是每个国家一个页面。这是诚实的覆盖：没有本地观察价格却建国家页面，会暗示我们没有的本地知识。这里的背景是{cn}及其货币{cur}；每{u}价格是标注的参考换算。",
      "许多长尾资产是较窄的市场或有自身条款的合约：价格平坦可能意味着市场休市或最后一笔交易已旧，而非价值稳定。先看单位，再看数字。来源：Radar Price数据库。"] },
    alert: { head: "{a}价格提醒：选择不打扰也不错过的阈值", paras: [
      "好的提醒从资产自身的波动出发，而不是期望的数字。比普通一周波动更接近当前价格的阈值会在日常噪声中反复触发，直到您忽略它；无法达到的阈值永远不会触发。把阈值设在真正会改变您决定的水平。",
      "区分方向：「高于」在您等待卖出或担心买贵时重要；「低于」在等待买入时重要。阈值以每{u} {cur}计：若只有汇率变动，提醒可能在{a}全球未动时触发。提醒是查看的信号，不是行动的命令。来源：Radar Price数据库。"] },
  },
  ja: {
    home: { head: "{cn}のページ：作り方と読み方", paras: [
      "このページは、215か国を97言語でカバーするサイトへの{cn}の入口です。すべての数字は{cur}とここで慣習的な単位で表示されます。金が先頭なのは最も多い質問だからで、最初に読むのは幅です。価格のある主要資産{priced}件のうち、今日{up}件が上昇し{down}件が下落しています。",
      "各数字には二つの層があります。世界価格と{cur}の為替レートです。世界価格から換算した数字は表示された参考推定であり、記録した現地の観測価格は日付とともに表示され、推定と決して混ざりません。価格は目安で遅れることがあり、ここにあるものは売買の助言ではありません。出典：Radar Priceデータベース。"] },
    rates: { head: "{cn}で為替レートを読む：スプレッドに騙されないために", paras: [
      "表は{cur}に対する各通貨を示します。これは中間参考レート、市場の買値と売値の理論的中点であり、銀行や両替商が提示するレートではありません。各取引相手はその点の周りに自らのスプレッドを加えます。下で買い、上で売り、スプレッドの大きさは場所と金額で異なります。",
      "表示の向きに注意してください。「1ドル = X {cur}」とその逆数は同じことの二つの数字で、混同すると結論が逆転します。常に同じ時点で比較してください。出典：Radar Priceデータベース。"] },
    calc: { head: "金の計算機：何を計算し、何を計算しないか", paras: [
      "すべての計算機は同じ価格と単純な計算で動きます。重量×純度割合×純金の単位価格です。カラットは算術的な分数です。21カラットの金は1000分の875で、1グラムに0.875グラムの純金を含み、18カラットは0.75を含みます。",
      "計算値は純金属のみです。加工賃、バーのプレミアム、販売者の利益、買戻し割引は含まれません。そのため{cn}の店の価格はここで見るものと異なります。ザカート計算機は数字を計算するもので、宗教的判断ではありません。出典：Radar Priceデータベース。"] },
    compare: { head: "二資産の比率を読む：何を語り、何を隠すか", paras: [
      "この道具の真の価値は今の数字ではなく、時間を通じた比率です。比率は比較から通貨を取り除きます。ドルや{cur}の動きに汚されず、二資産の関係が見えます。比率が上がるとき、第一の資産は相対的に第二を上回っています。",
      "しかし比率は隠しもします。平らな比率は両者が一緒に上がるか下がるかかもしれず、歴史的極値が平均に「戻る」必要はありません。今日の水準を記憶ではなく全履歴と比較してください。これは記述的な読み方で、売買シグナルではありません。出典：Radar Priceデータベース。"] },
    markets: { head: "{cn}の市場ボード：全体像を読む", paras: [
      "このボードは{cur}で価格のある主要資産{priced}件を集めます。最初に読むのは単独の価格ではなく幅です。今日{up}件が上昇し{down}件が下落しています。一方向への広い幅は、ドルやリスク選好のような共通の要因を示します。",
      "カテゴリー間の比較の前にカテゴリー内で比較し、日次パーセントの意味が同じでないことを覚えてください。暗号資産の2%は普通の日、金や主要通貨の2%は出来事です。{cur}の各数字は資産とあなたの通貨、二つの動きを担います。出典：Radar Priceデータベース。"] },
    tail: { head: "なぜ{a}は世界ページにあるのか、その価格の読み方", paras: [
      "{a}は私たちのロングテールに属します。国ごとのページではなく、言語ごとに一つの世界ページを持つ資産です。これは正直なカバーです。観測した現地価格なしに国ページを作ることは、持っていない現地知識を暗示します。ここの文脈は{cn}とその通貨{cur}で、{u}あたりの価格は表示された参考換算です。",
      "テールの多くの資産はより狭い市場や独自条件の契約です。平らな価格は市場が閉じているか最後の取引が古いことを意味し、安定した価値ではありません。数字の前に単位に注意してください。出典：Radar Priceデータベース。"] },
    alert: { head: "{a}の価格アラート：煩わせず見逃さない閾値を選ぶ", paras: [
      "良いアラートは、望む数字ではなく資産自身の変動から始まります。通常の一週間の動きより現在価格に近い閾値は、無視するまで日々のノイズで鳴り続け、到達不能な閾値は決して鳴りません。閾値は、到達したときに本当に判断を変える水準に置いてください。",
      "方向を分けてください。「上」は売るのを待つときや高く買うのを恐れるときに重要で、「下」は買うのを待つときに重要です。閾値は{u}あたり{cur}です。為替レートだけが動けば、{a}が世界的に動かなくてもアラートが鳴ることがあります。アラートは見る合図であり、行動の命令ではありません。出典：Radar Priceデータベース。"] },
  },
  ko: {
    home: { head: "{cn} 페이지: 어떻게 만들어졌고 어떻게 읽는가", paras: [
      "이 페이지는 215개국을 97개 언어로 다루는 사이트로 들어가는 {cn}의 문입니다. 모든 숫자는 {cur}와 이곳에서 익숙한 단위로 표시됩니다. 금이 앞에 있는 것은 가장 자주 묻는 질문이기 때문이며, 먼저 읽는 것은 폭입니다. 가격이 있는 주요 자산 {priced}개 중 오늘 {up}개가 오르고 {down}개가 내립니다.",
      "각 숫자에는 두 층이 있습니다. 세계 가격과 {cur} 환율입니다. 세계 가격에서 환산한 숫자는 표시된 참고 추정치이며, 기록한 현지 관측 가격은 날짜와 함께 표시되고 추정치와 결코 섞이지 않습니다. 가격은 참고용이며 지연될 수 있고, 이곳의 어떤 것도 매수·매도 조언이 아닙니다. 출처: Radar Price 데이터베이스."] },
    rates: { head: "{cn}에서 환율 읽기: 마진에 속지 않기", paras: [
      "표는 {cur}에 대한 각 통화를 보여줍니다. 이는 중간 참고 환율, 시장 매수가와 매도가의 이론적 중간점이며 은행이나 환전소가 제시할 환율이 아닙니다. 각 상대방은 그 점 주변에 자신의 마진을 더합니다. 아래에서 사고 위에서 팔며, 마진의 크기는 장소와 금액에 따라 다릅니다.",
      "표시 방향에 주의하세요. «1달러 = X {cur}»와 그 역수는 같은 것의 두 숫자이며, 혼동하면 결론이 뒤집힙니다. 항상 같은 시점에 비교하세요. 출처: Radar Price 데이터베이스."] },
    calc: { head: "금 계산기: 무엇을 계산하고 무엇을 계산하지 않는가", paras: [
      "모든 계산기는 같은 가격과 단순한 계산으로 작동합니다. 무게 × 순도 비율 × 순금 단위 가격입니다. 캐럿은 산술 분수입니다. 21캐럿 금은 1000분의 875로, 1그램에 0.875그램의 순금을 포함하고 18캐럿은 0.75를 포함합니다.",
      "계산된 가치는 순금속뿐입니다. 세공비, 골드바 프리미엄, 판매자 마진, 재매입 할인은 없습니다. 그래서 {cn} 상점의 가격은 여기서 보는 것과 다릅니다. 자카트 계산기는 숫자를 계산할 뿐 종교적 판단이 아닙니다. 출처: Radar Price 데이터베이스."] },
    compare: { head: "두 자산의 비율 읽기: 무엇을 말하고 무엇을 숨기는가", paras: [
      "이 도구의 진짜 가치는 지금 숫자가 아니라 시간에 따른 비율입니다. 비율은 비교에서 통화를 제거합니다. 달러나 {cur}의 움직임에 오염되지 않은 두 자산의 관계를 봅니다. 비율이 오르면 첫 번째 자산이 상대적으로 두 번째를 앞선 것입니다.",
      "그러나 비율은 숨기기도 합니다. 평평한 비율은 둘이 함께 오르거나 내리는 것일 수 있고, 역사적 극단이 평균으로 «돌아올» 필요는 없습니다. 오늘 수준을 기억이 아닌 전체 역사와 비교하세요. 이는 서술적 읽기이며 매수·매도 신호가 아닙니다. 출처: Radar Price 데이터베이스."] },
    markets: { head: "{cn} 시장 보드: 전체 그림 읽기", paras: [
      "이 보드는 {cur}로 가격이 있는 주요 자산 {priced}개를 모읍니다. 먼저 읽는 것은 단일 가격이 아니라 폭입니다. 오늘 {up}개 자산이 오르고 {down}개가 내립니다. 한 방향으로 넓은 폭은 달러나 위험 선호 같은 공통 동인을 나타냅니다.",
      "범주 간 비교 전에 범주 안에서 비교하고, 일일 퍼센트의 의미가 같지 않음을 기억하세요. 암호화폐 2%는 보통 날이고 금이나 주요 통화 2%는 사건입니다. {cur}의 각 숫자는 자산과 당신의 통화, 두 움직임을 담습니다. 출처: Radar Price 데이터베이스."] },
    tail: { head: "왜 {a}는 세계 페이지에 있는가, 그 가격을 읽는 법", paras: [
      "{a}는 우리의 롱테일에 속합니다. 국가별 페이지가 아니라 언어별 세계 페이지 하나를 가진 자산입니다. 이는 정직한 범위입니다. 관측한 현지 가격 없이 국가 페이지를 만드는 것은 없는 현지 지식을 암시합니다. 이곳의 맥락은 {cn}와 그 통화 {cur}이며, {u}당 가격은 표시된 참고 환산입니다.",
      "테일의 많은 자산은 더 좁은 시장이거나 자체 조건을 가진 계약입니다. 평평한 가격은 시장이 닫혔거나 마지막 거래가 오래됐음을 의미할 수 있으며 안정된 가치가 아닙니다. 숫자보다 단위에 주의하세요. 출처: Radar Price 데이터베이스."] },
    alert: { head: "{a} 가격 알림: 귀찮게 하지 않고 놓치지 않는 임계값 고르기", paras: [
      "좋은 알림은 원하는 숫자가 아니라 자산 자체의 변동성에서 시작합니다. 보통 한 주의 움직임보다 현재 가격에 가까운 임계값은 무시할 때까지 일일 소음에 울리고, 도달할 수 없는 임계값은 결코 울리지 않습니다. 임계값은 도달했을 때 정말로 결정을 바꿀 수준에 두세요.",
      "방향을 나누세요. «위»는 팔기를 기다리거나 비싸게 살까 두려울 때 중요하고, «아래»는 사기를 기다릴 때 중요합니다. 임계값은 {u}당 {cur}입니다. 환율만 움직이면 {a}가 세계적으로 움직이지 않아도 알림이 울릴 수 있습니다. 알림은 보라는 신호이지 행동 명령이 아닙니다. 출처: Radar Price 데이터베이스."] },
  },
  vi: {
    home: { head: "Trang {cn}: cách xây dựng và cách đọc", paras: [
      "Trang này là cửa của {cn} vào một trang web bao phủ 215 quốc gia bằng 97 ngôn ngữ, mỗi con số bằng {cur} và đơn vị quen thuộc tại đây. Vàng đứng đầu vì đó là câu hỏi thường gặp nhất, và điều đọc đầu tiên là độ rộng: trong {priced} tài sản chính có giá, hôm nay {up} tăng và {down} giảm.",
      "Mỗi con số có hai lớp: giá toàn cầu và tỷ giá {cur}. Con số quy đổi từ giá toàn cầu là ước tính tham khảo có nhãn; giá địa phương quan sát được, nơi chúng tôi ghi lại, hiển thị kèm ngày và không bao giờ trộn với ước tính. Giá chỉ mang tính tham khảo, có thể chậm, và không điều gì ở đây là lời khuyên mua hay bán. Nguồn: cơ sở dữ liệu Radar Price."] },
    rates: { head: "Đọc tỷ giá tại {cn} mà không bị chênh lệch đánh lừa", paras: [
      "Bảng hiển thị các tiền tệ so với {cur}. Đây là tỷ giá tham khảo trung bình: điểm giữa lý thuyết giữa mua và bán của thị trường, không phải tỷ giá ngân hàng hay quầy đổi tiền sẽ báo cho bạn. Mỗi bên thêm chênh lệch của mình quanh điểm đó — mua thấp hơn và bán cao hơn — và độ lớn chênh lệch khác nhau theo nơi và số tiền.",
      "Chú ý chiều báo giá: «một đô la = X {cur}» và nghịch đảo của nó là hai con số cho cùng một thứ, nhầm lẫn sẽ đảo ngược kết luận. Luôn so sánh tại cùng thời điểm. Nguồn: cơ sở dữ liệu Radar Price."] },
    calc: { head: "Máy tính vàng: tính gì và không tính gì", paras: [
      "Mọi máy tính đều dựa trên cùng một giá và phép tính đơn giản: trọng lượng nhân phân số độ tinh khiết nhân giá đơn vị vàng nguyên chất. Karat là phân số số học: vàng 21 karat là 875 phần nghìn, mỗi gram chứa 0,875 gram vàng nguyên chất, và 18 karat chứa 0,75.",
      "Giá trị tính được chỉ là kim loại nguyên chất: không tiền công, không phụ phí thỏi hay xu, không biên lợi nhuận người bán và không chiết khấu mua lại. Vì vậy giá tại cửa hàng ở {cn} sẽ khác điều bạn thấy ở đây. Máy tính zakat tính con số, không phải phán quyết tôn giáo. Nguồn: cơ sở dữ liệu Radar Price."] },
    compare: { head: "Đọc tỷ lệ giữa hai tài sản: nó nói gì và giấu gì", paras: [
      "Giá trị thật của công cụ này không phải con số hiện tại mà là tỷ lệ theo thời gian. Tỷ lệ loại bỏ tiền tệ khỏi so sánh: bạn thấy quan hệ giữa hai tài sản sạch khỏi biến động của đô la hay {cur}. Khi tỷ lệ tăng, tài sản đầu tiên vượt tài sản thứ hai theo nghĩa tương đối.",
      "Nhưng tỷ lệ cũng giấu: tỷ lệ phẳng có thể là cả hai cùng tăng hoặc cùng giảm, và cực trị lịch sử không buộc phải «quay về» trung bình. So sánh mức hôm nay với toàn bộ lịch sử, không phải trí nhớ. Đây là cách đọc mô tả, không phải tín hiệu mua hay bán. Nguồn: cơ sở dữ liệu Radar Price."] },
    markets: { head: "Bảng thị trường {cn}: đọc bức tranh toàn cảnh", paras: [
      "Bảng này tập hợp {priced} tài sản chính có giá bằng {cur}. Điều đọc đầu tiên không phải một giá riêng lẻ mà là độ rộng: hôm nay {up} tài sản tăng và {down} giảm. Độ rộng lớn theo một hướng cho thấy động lực chung, như đô la hay khẩu vị rủi ro.",
      "So sánh trong từng nhóm trước khi so sánh giữa các nhóm, và nhớ phần trăm hằng ngày không có nghĩa như nhau: 2% ở tiền điện tử là ngày thường, 2% ở vàng hay tiền tệ chính là sự kiện. Mỗi con số bằng {cur} mang hai biến động: của tài sản và của tiền của bạn. Nguồn: cơ sở dữ liệu Radar Price."] },
    tail: { head: "Vì sao {a} ở trang toàn cầu và cách đọc giá của nó", paras: [
      "{a} thuộc đuôi dài của chúng tôi: tài sản có một trang toàn cầu cho mỗi ngôn ngữ thay vì mỗi quốc gia. Đó là phạm vi trung thực: tạo trang quốc gia mà không có giá địa phương quan sát được sẽ hàm ý kiến thức địa phương chúng tôi không có. Bối cảnh ở đây là {cn} và tiền của nó, {cur}; giá mỗi {u} là quy đổi tham khảo có nhãn.",
      "Nhiều tài sản đuôi là thị trường hẹp hơn hoặc hợp đồng có điều khoản riêng: giá phẳng có thể nghĩa là thị trường đóng cửa hoặc giao dịch cuối đã cũ, không phải giá trị ổn định. Chú ý đơn vị trước con số. Nguồn: cơ sở dữ liệu Radar Price."] },
    alert: { head: "Cảnh báo giá {a}: chọn ngưỡng không quấy rầy và không bỏ lỡ", paras: [
      "Cảnh báo tốt bắt đầu từ biến động của chính tài sản, không phải con số mong muốn. Ngưỡng gần giá hiện tại hơn biến động một tuần thường sẽ kêu theo nhiễu hằng ngày đến khi bạn bỏ qua; ngưỡng không thể đạt sẽ không bao giờ kêu. Đặt ngưỡng ở mức thực sự thay đổi quyết định của bạn nếu đạt tới.",
      "Tách các hướng: «trên» quan trọng nếu bạn chờ bán hoặc sợ mua đắt hơn; «dưới» quan trọng nếu chờ mua. Ngưỡng tính bằng {cur} mỗi {u}: nếu chỉ tỷ giá biến động, cảnh báo có thể kêu mà {a} không biến động toàn cầu. Cảnh báo là tín hiệu để xem, không phải lệnh hành động. Nguồn: cơ sở dữ liệu Radar Price."] },
  },
  th: {
    home: { head: "หน้า {cn}: สร้างอย่างไรและอ่านอย่างไร", paras: [
      "หน้านี้คือประตูของ {cn} สู่เว็บไซต์ที่ครอบคลุม 215 ประเทศใน 97 ภาษา ทุกตัวเลขเป็น {cur} และหน่วยที่คุ้นเคยที่นี่ ทองอยู่ข้างหน้าเพราะเป็นคำถามที่ถามบ่อยที่สุด และสิ่งที่อ่านก่อนคือความกว้าง: จากสินทรัพย์หลักที่มีราคา {priced} รายการ วันนี้ {up} รายการขึ้นและ {down} รายการลง",
      "ทุกตัวเลขมีสองชั้น: ราคาโลกและอัตราแลกเปลี่ยนของ {cur} ตัวเลขที่แปลงจากราคาโลกคือค่าประมาณอ้างอิงที่มีป้ายกำกับ ราคาท้องถิ่นที่สังเกตได้ ในที่ที่เราบันทึกไว้ จะแสดงพร้อมวันที่และไม่ปนกับค่าประมาณ ราคาเป็นเพียงข้อมูลบ่งชี้ อาจล่าช้า และไม่มีสิ่งใดที่นี่เป็นคำแนะนำซื้อหรือขาย แหล่งที่มา: ฐานข้อมูล Radar Price"] },
    rates: { head: "อ่านอัตราแลกเปลี่ยนใน {cn} โดยไม่ถูกส่วนต่างหลอก", paras: [
      "ตารางแสดงสกุลเงินเทียบกับ {cur} นี่คืออัตราอ้างอิงกลาง: จุดกึ่งกลางทางทฤษฎีระหว่างซื้อและขายของตลาด ไม่ใช่อัตราที่ธนาคารหรือร้านแลกเงินจะเสนอให้คุณ แต่ละฝ่ายบวกส่วนต่างของตนรอบจุดนั้น — ซื้อต่ำกว่าและขายสูงกว่า — และขนาดส่วนต่างต่างกันตามสถานที่และจำนวนเงิน",
      "ระวังทิศทางการเสนอราคา: «หนึ่งดอลลาร์ = X {cur}» และส่วนกลับของมันคือสองตัวเลขของสิ่งเดียวกัน สับสนจะกลับข้อสรุป เปรียบเทียบในเวลาเดียวกันเสมอ แหล่งที่มา: ฐานข้อมูล Radar Price"] },
    calc: { head: "เครื่องคำนวณทอง: คำนวณอะไรและไม่คำนวณอะไร", paras: [
      "เครื่องคำนวณทั้งหมดทำงานจากราคาเดียวกันและการคำนวณง่าย ๆ: น้ำหนักคูณเศษส่วนความบริสุทธิ์คูณราคาหน่วยทองบริสุทธิ์ กะรัตคือเศษส่วนเลขคณิต: ทอง 21 กะรัตคือ 875 ส่วนในพัน แต่ละกรัมมีทองบริสุทธิ์ 0.875 กรัม และ 18 กะรัตมี 0.75",
      "มูลค่าที่คำนวณได้คือโลหะบริสุทธิ์เท่านั้น: ไม่มีค่ากำเหน็จ ไม่มีส่วนเพิ่มแท่งหรือเหรียญ ไม่มีกำไรผู้ขาย และไม่มีส่วนลดรับซื้อคืน ดังนั้นราคาในร้านที่ {cn} จะต่างจากที่เห็นที่นี่ เครื่องคำนวณซะกาตคำนวณตัวเลข ไม่ใช่คำตัดสินทางศาสนา แหล่งที่มา: ฐานข้อมูล Radar Price"] },
    compare: { head: "อ่านอัตราส่วนระหว่างสินทรัพย์สองรายการ: มันบอกอะไรและซ่อนอะไร", paras: [
      "คุณค่าที่แท้จริงของเครื่องมือนี้ไม่ใช่ตัวเลขตอนนี้ แต่อัตราส่วนตลอดเวลา อัตราส่วนตัดสกุลเงินออกจากการเปรียบเทียบ: คุณเห็นความสัมพันธ์ของสินทรัพย์สองรายการสะอาดจากการเคลื่อนไหวของดอลลาร์หรือ {cur} เมื่ออัตราส่วนขึ้น สินทรัพย์แรกทำได้ดีกว่าสินทรัพย์ที่สองในเชิงสัมพัทธ์",
      "แต่อัตราส่วนก็ซ่อนเช่นกัน: อัตราส่วนแบนอาจหมายถึงทั้งสองขึ้นหรือลงพร้อมกัน และค่าสุดขีดในประวัติศาสตร์ไม่จำเป็นต้อง «กลับ» สู่ค่าเฉลี่ย เปรียบเทียบระดับวันนี้กับประวัติทั้งหมด ไม่ใช่ความจำ นี่คือการอ่านเชิงพรรณนา ไม่ใช่สัญญาณซื้อหรือขาย แหล่งที่มา: ฐานข้อมูล Radar Price"] },
    markets: { head: "กระดานตลาด {cn}: อ่านภาพรวมทั้งหมด", paras: [
      "กระดานนี้รวมสินทรัพย์หลักที่มีราคา {priced} รายการใน {cur} สิ่งที่อ่านก่อนไม่ใช่ราคาเดี่ยว แต่คือความกว้าง: วันนี้สินทรัพย์ {up} รายการขึ้นและ {down} รายการลง ความกว้างมากในทิศทางเดียวบ่งชี้ตัวขับเคลื่อนร่วม เช่น ดอลลาร์หรือความต้องการเสี่ยง",
      "เปรียบเทียบภายในหมวดก่อนเปรียบเทียบข้ามหมวด และจำไว้ว่าเปอร์เซ็นต์รายวันไม่ได้หมายความเหมือนกัน: 2% ในคริปโตคือวันธรรมดา 2% ในทองหรือสกุลเงินหลักคือเหตุการณ์ ทุกตัวเลขใน {cur} มีสองการเคลื่อนไหว: ของสินทรัพย์และของเงินของคุณ แหล่งที่มา: ฐานข้อมูล Radar Price"] },
    tail: { head: "ทำไม {a} อยู่บนหน้าโลกและวิธีอ่านราคาของมัน", paras: [
      "{a} อยู่ในหางยาวของเรา: สินทรัพย์ที่มีหน้าโลกหนึ่งหน้าต่อภาษา แทนที่จะเป็นต่อประเทศ นั่นคือการครอบคลุมที่ซื่อสัตย์: การสร้างหน้าประเทศโดยไม่มีราคาท้องถิ่นที่สังเกตได้จะสื่อความรู้ท้องถิ่นที่เราไม่มี บริบทที่นี่คือ {cn} และเงินของมัน {cur} ราคาต่อ {u} คือการแปลงอ้างอิงที่มีป้ายกำกับ",
      "สินทรัพย์หางหลายรายการเป็นตลาดที่แคบกว่าหรือสัญญาที่มีเงื่อนไขเฉพาะ: ราคาแบนอาจหมายถึงตลาดปิดหรือการซื้อขายสุดท้ายเก่า ไม่ใช่มูลค่าคงที่ ระวังหน่วยก่อนตัวเลข แหล่งที่มา: ฐานข้อมูล Radar Price"] },
    alert: { head: "การแจ้งเตือนราคา {a}: เลือกเกณฑ์ที่ไม่รบกวนและไม่พลาด", paras: [
      "การแจ้งเตือนที่ดีเริ่มจากความผันผวนของสินทรัพย์เอง ไม่ใช่ตัวเลขที่อยากได้ เกณฑ์ที่ใกล้ราคาปัจจุบันกว่าการเคลื่อนไหวหนึ่งสัปดาห์ปกติจะดังตามเสียงรบกวนรายวันจนคุณเพิกเฉย เกณฑ์ที่ไปไม่ถึงจะไม่ดังเลย วางเกณฑ์ในระดับที่จะเปลี่ยนการตัดสินใจของคุณจริงหากไปถึง",
      "แยกทิศทาง: «เหนือ» สำคัญหากคุณรอขายหรือกลัวซื้อแพงกว่า «ใต้» สำคัญหากรอซื้อ เกณฑ์เป็น {cur} ต่อ {u}: หากมีเพียงอัตราแลกเปลี่ยนเคลื่อนไหว การแจ้งเตือนอาจดังโดย {a} ไม่เคลื่อนไหวทั่วโลก การแจ้งเตือนคือสัญญาณให้ดู ไม่ใช่คำสั่งให้ทำ แหล่งที่มา: ฐานข้อมูล Radar Price"] },
  },
  it: {
    home: { head: "La pagina {cn}: come è costruita e come leggerla", paras: [
      "Questa pagina è la porta di {cn} verso un sito che copre 215 paesi in 97 lingue, ogni cifra in {cur} e nelle unità abituali qui. L'oro è davanti perché è la domanda più frequente, e per prima si legge l'ampiezza: di {priced} attività principali con prezzo, oggi {up} salgono e {down} scendono.",
      "Ogni cifra ha due strati: il prezzo globale e il tasso di cambio di {cur}. Una cifra convertita dal prezzo globale è una stima di riferimento etichettata; un prezzo locale osservato, dove lo abbiamo documentato, appare con la sua data e non si mescola mai con la stima. I prezzi sono indicativi, possono ritardare e nulla qui è consiglio di acquisto o vendita. Fonte: database Radar Price."] },
    rates: { head: "Leggere il tasso di cambio in {cn} senza farsi ingannare dal margine", paras: [
      "La tabella mostra le valute rispetto a {cur}. È un tasso di riferimento medio: il punto medio teorico tra acquisto e vendita del mercato, non il tasso che una banca o un cambiavalute vi quoterà. Ogni controparte aggiunge il suo margine intorno a quel punto — compra sotto e vende sopra — e la dimensione del margine differisce per luogo e importo.",
      "Attenzione alla direzione della quotazione: «un dollaro = X {cur}» e il suo inverso sono due numeri per una stessa cosa, e confonderli rovescia la conclusione. Confrontate sempre nello stesso momento. Fonte: database Radar Price."] },
    calc: { head: "I calcolatori dell'oro: cosa calcolano e cosa no", paras: [
      "Tutti i calcolatori partono dallo stesso prezzo e da un conto semplice: peso per frazione di purezza per prezzo dell'unità di oro puro. Il carato è una frazione aritmetica: l'oro 21 carati è 875 millesimi, ogni grammo porta 0,875 grammi di oro puro, e il 18 ne porta 0,75.",
      "Il valore calcolato è solo il metallo puro: senza manifattura, senza premio di lingotto o moneta, senza margine del venditore e senza sconto di riacquisto. Perciò il prezzo in un negozio in {cn} differirà da quello visto qui. Il calcolatore della zakat calcola numeri, non una decisione religiosa. Fonte: database Radar Price."] },
    compare: { head: "Leggere un rapporto tra due attività: cosa dice e cosa nasconde", paras: [
      "Il vero valore di questo strumento non è il numero di ora, ma il rapporto nel tempo. Un rapporto cancella la valuta dal confronto: vedete la relazione tra le due attività pulita dal movimento del dollaro o di {cur}. Quando il rapporto sale, la prima attività ha superato la seconda in termini relativi.",
      "Ma un rapporto nasconde anche: un rapporto piatto può significare due attività che salgono o scendono insieme, e un estremo storico non deve «tornare» alla sua media. Confrontate il livello di oggi con tutta la sua storia, non con la memoria. È una lettura descrittiva, non un segnale di acquisto o vendita. Fonte: database Radar Price."] },
    markets: { head: "Il tabellone dei mercati in {cn}: leggere il quadro completo", paras: [
      "Questo tabellone raccoglie {priced} attività principali con prezzo in {cur}. Per prima non si legge un singolo prezzo, ma l'ampiezza: oggi {up} attività salgono e {down} scendono. Un'ampiezza larga in una direzione indica un motore comune, come il dollaro o l'appetito per il rischio.",
      "Confrontate dentro ogni categoria prima che tra categorie, e ricordate che le percentuali giornaliere non significano lo stesso: 2% in una criptovaluta è una giornata ordinaria, 2% nell'oro o in una valuta principale è un evento. Ogni cifra in {cur} porta due movimenti: quello dell'attività e quello della vostra valuta. Fonte: database Radar Price."] },
    tail: { head: "Perché {a} vive su una pagina globale e come leggere il suo prezzo", paras: [
      "{a} appartiene alla nostra coda lunga: attività con una pagina globale per lingua invece che una per paese. È copertura onesta: creare una pagina paese senza prezzo locale osservato insinuerebbe una conoscenza locale che non abbiamo. Il contesto qui è {cn} e la sua valuta, {cur}; il prezzo per {u} è una conversione di riferimento etichettata.",
      "Molte attività della coda sono mercati più stretti o contratti con termini propri: un prezzo piatto può significare mercato chiuso o ultima transazione vecchia, non valore stabile. Attenzione all'unità prima del numero. Fonte: database Radar Price."] },
    alert: { head: "Avviso di prezzo {a}: scegliere una soglia che non disturbi né manchi", paras: [
      "Un buon avviso parte dalla volatilità dell'attività stessa, non da un numero desiderato. Una soglia più vicina al prezzo attuale del movimento di una settimana ordinaria scatterà sul rumore quotidiano finché la ignorerete; una irraggiungibile non scatterà mai. Mettete la soglia a un livello che cambierebbe davvero la vostra decisione.",
      "Separate le direzioni: «sopra» conta se aspettate di vendere o temete di comprare più caro; «sotto» conta se aspettate di comprare. La soglia è in {cur} per {u}: se si muove solo il tasso di cambio, l'avviso può scattare senza che {a} si muova globalmente. Un avviso è un segnale per guardare, non un ordine di agire. Fonte: database Radar Price."] },
  },
};

export function editorialTop8(
  lang: string,
  view: EditorialView,
  tail: boolean,
  v: EditorialVars,
): { head: string; paras: string[]; alertHead: string; alertParas: string[] } | null {
  const pack = T[lang];
  if (!pack) return null;
  const key = view === "asset" ? (tail ? "tail" : null) : view;
  const piece = key ? pack[key] : undefined;
  const alert = view === "asset" ? pack.alert : undefined;
  if (!piece && !alert) return null;
  return {
    head: piece ? fill(piece.head, v) : "",
    paras: piece ? piece.paras.map((p) => fill(p, v)) : [],
    alertHead: alert ? fill(alert.head, v) : "",
    alertParas: alert ? alert.paras.map((p) => fill(p, v)) : [],
  };
}
