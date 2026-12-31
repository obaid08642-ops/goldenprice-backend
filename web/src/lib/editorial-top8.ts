// Editorial top-8 expansion (Phase 10 slice D): en/ar already carry deep
// inline editorial in AssetPage.astro; this module adds the next six
// languages (es, fr, de, pt, hi, tr) so the top 8 languages have an
// editorial section on every AssetPage view. Machine-translated from the
// en/ar editorial themes and FLAGGED for native review — figures are
// passed in from data already on the page, no provider is named, derived
// values are labelled, nothing here is advice.
export const EDITORIAL_TOP8_LANGS = ["es", "fr", "de", "pt", "hi", "tr"] as const;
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
