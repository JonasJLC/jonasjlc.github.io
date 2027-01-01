/**
 * Which food in `frida.json` a recipe ingredient is, and what a piece or a decilitre of it weighs (ADR-14). Data only:
 * `recipe.ts` does the work. Frida lacks some goods, and those point at the nearest food with about the same energy. What
 * a person picks in the recipe always wins over this table.
 *
 * Names are lower case, without amounts, size words or "frisk" in front (see `namesFor`). A name belongs to one row only.
 */
export type Weights = {
  /** Grams of the edible part of one piece. */
  pc?: number;
  /** Grams per millilitre; 1 when left out. Used for ml, dl, spoons. */
  ml?: number;
  /** Other units in grams: a can without its liquid, a slice, a clove. */
  per?: Readonly<Record<string, number>>;
  /** Grams when the recipe gives no amount. */
  some?: number;
};

const can = (g: number): Weights => ({ per: { dåse: g } });
const herbs = 0.3;

export const ingredientFoods: readonly (readonly [food: number, names: string, weights?: Weights])[] = [
  // ---- Vegetables, fruit
  [716, 'løg, gule løg, gult løg, rødløg, røde løg, rødt løg', { pc: 90, ml: 0.55 }], [716, 'skalotteløg, skalotter', { pc: 30, ml: 0.55 }],
  [205, 'hvidløg, hvidløgsfed, fed hvidløg', { pc: 4, ml: 0.6, per: { fed: 4 } }], [1837, 'perleløg', { pc: 10 }],
  [740, 'forårsløg', { pc: 15, ml: 0.3, per: { bundt: 100, stængel: 15 } }], [824, 'porre, porrer', { pc: 150 }],
  [24, 'gulerod, gulerødder', { pc: 75 }], [4, 'kartoffel, kartofler', { pc: 100 }], [846, 'nye kartofler', { pc: 50 }], [4, 'bagekartoffel, bagekartofler', { pc: 250 }],
  [714, 'sød kartoffel, søde kartofler', { pc: 250 }], [614, 'squash, courgette, zucchini', { pc: 250 }], [69, 'aubergine, auberginer', { pc: 250 }],
  [38, 'peberfrugt, peberfrugter, rød peberfrugt, røde peberfrugter', { pc: 140 }], [37, 'grøn peberfrugt', { pc: 140 }], [1721, 'gul peberfrugt', { pc: 140 }],
  [808, 'chili, chilier, rød chili, grøn chili, jalapeno, jalapenos, jalapeño, jalapeños', { pc: 15, ml: 0.5 }],
  [388, 'agurk, agurker', { pc: 330 }], [404, 'cornichoner, syltede agurker, syltet agurk, agurkesalat', { pc: 8 }],
  [52, 'tomat, tomater', { pc: 90 }], [52, 'cherrytomat, cherrytomater, blommetomater', { pc: 12 }],
  [596, 'hakkede tomater, flåede tomater, passata', can(400)], [169, 'soltørrede tomater, soltørret tomat', { pc: 8, ml: 0.5 }],
  [1216, 'tomatkoncentrat, koncentreret tomatpuré, koncentreret tomatpure', { ml: 1.1, per: { dåse: 70 } }], [1246, 'tomatpuré, tomatpure', { ml: 1.1, per: { dåse: 140 } }],
  [961, 'champignon, champignoner, svampe, shiitake, shiitake svampe, portobello', { pc: 18 }], [17, 'broccoli', { pc: 300 }], [14, 'blomkål', { pc: 600 }],
  [49, 'spidskål', { pc: 700 }], [26, 'hvidkål', { pc: 1000 }], [44, 'rødkål', { pc: 800 }], [23, 'grønkål', { per: { håndfuld: 30 } }], [573, 'kinakål', { pc: 600 }],
  [643, 'pak choi', { pc: 150 }], [1744, 'hokkaido, hokkaido græskar, græskar', { pc: 800 }], [1745, 'butternut squash, butternut', { pc: 900 }],
  [13, 'bladselleri, stangselleri', { pc: 40, per: { stængel: 40 } }], [46, 'knoldselleri, selleri', { pc: 600 }], [43, 'rødbede, rødbeder', { pc: 120 }],
  [937, 'pastinak, pastinakker', { pc: 120 }], [976, 'persillerod, persillerødder', { pc: 90 }], [950, 'jordskok, jordskokker', { pc: 45 }],
  [50, 'spinat', { ml: 0.1, per: { håndfuld: 30 } }], [1741, 'babyspinat, baby spinat', { ml: 0.1, per: { håndfuld: 30 } }], [1492, 'rucola', { ml: 0.1, per: { håndfuld: 20 } }],
  [627, 'salat, blandet salat, salatmix, hjertesalat, feldsalat', { pc: 250, per: { håndfuld: 20 } }], [479, 'iceberg, icebergsalat', { pc: 400 }], [600, 'romainesalat', { pc: 250 }],
  [64, 'asparges, grønne asparges', { pc: 20, per: { bundt: 400 } }], [1822, 'haricots verts, grønne bønner'], [1061, 'sukkerærter'], [1821, 'ærter, grønne ærter', { ml: 0.65 }],
  [1806, 'edamamebønner, pillede edamamebønner, edamame', { ml: 0.65 }], [1164, 'majs', { ml: 0.7, per: { dåse: 285 } }], [31, 'majskolbe, majskolber', { pc: 120 }],
  [970, 'bønnespirer', { per: { pakke: 200, håndfuld: 30 } }], [65, 'fennikel', { pc: 200 }], [62, 'ingefær, galangarod', { pc: 20, ml: 0.6, per: { cm: 5 } }],
  [616, 'avocado, avocadoer', { pc: 140 }], [1859, 'mango, mangoer', { pc: 250 }], [1855, 'ananas', { pc: 800, per: { dåse: 340 } }], [2, 'æble, æbler', { pc: 130 }], [9, 'pære, pærer', { pc: 130 }],
  [3, 'banan, bananer', { pc: 110 }], [70, 'appelsin, appelsiner', { pc: 150 }], [1848, 'blåbær', { ml: 0.6 }], [1, 'jordbær', { ml: 0.6 }], [1850, 'hindbær', { ml: 0.5 }], [350, 'tranebær', { ml: 0.5 }],
  [632, 'granatæblekerner', { ml: 0.6 }], [533, 'dadler, dadel', { pc: 8 }], [880, 'rosiner', { ml: 0.6 }],
  // A citrus fruit in a recipe is its juice and peel.
  [268, 'citron, citroner, citronsaft', { pc: 35 }], [268, 'lime, limes, limesaft', { pc: 20 }], [1862, 'ananasjuice'], [1863, 'appelsinjuice'], [1866, 'æblejuice'],
  [251, 'oliven, sorte oliven', { pc: 4, ml: 0.6 }], [371, 'grønne oliven', { pc: 4, ml: 0.6 }],

  // ---- Meat, fish, egg
  [942, 'hakket oksekød, hakket okse, oksefars'], [945, 'hakket svinekød, hakket grisekød, karbonadedej'], [1070, 'hakket kalv og flæsk, hakket kalv- og flæskekød'], [1740, 'hakket kylling, hakket kyllingekød'],
  [795, 'kyllingefilet, kyllingefileter, kyllingebryst, kyllingebryster, kyllingebrystfilet, kyllingeinderfilet, kylling, kyllingekød', { pc: 150 }], [907, 'kyllingebryst med skind', { pc: 180 }],
  [886, 'kyllingelår, kyllingeoverlår', { pc: 110 }], [1037, 'suppehøne, høne'], [1137, 'bacon', { pc: 15, per: { skive: 15 } }], [216, 'guanciale, pancetta'],
  [301, 'chorizo'], [489, 'nduja, salami, pepperoni', { ml: 1, per: { skive: 5 } }], [1161, 'salsiccia, salsiccia pølse', { pc: 100 }], [982, 'medister, medisterpølse'], [1143, 'pølse, pølser', { pc: 50 }],
  [693, 'skinke, kogt skinke', { per: { skive: 15 } }], [1918, 'serranoskinke, parmaskinke, lufttørret skinke', { per: { skive: 12 } }], [1249, 'ribbensteg, flæsk, stegeflæsk, flæskesteg, flæskesteg med sprød svær', { pc: 60 }],
  [1689, 'svinekæber, grisekæber'], [949, 'nakkefilet'], [771, 'svinemørbrad, mørbrad', { pc: 450 }], [980, 'oksebov'], [870, 'osso buco'], [1149, 'entrecote, entrecotes', { pc: 250 }], [966, 'tykstegsbøf', { pc: 200 }],
  [1759, 'flanksteak', { pc: 600 }], [994, 'lammebov'], [796, 'lammekølle'], [1016, 'andefedt', { ml: 0.9 }], [729, 'kalkunpålæg', { per: { skive: 12 } }],
  [1658, 'laks, laksefilet, laksefileter', { pc: 125 }], [1552, 'koldrøget laks, røget laks', { per: { skive: 20 } }], [72, 'torsk, torskefilet, torskefileter, hvid fisk', { pc: 125 }],
  [1548, 'rejer, tigerrejer, vannamei tigerrejer', { pc: 12 }], [825, 'tun, tun i vand', { per: { dåse: 120 } }], [1088, 'tun i olie', { per: { dåse: 130 } }], [778, 'ørredrogn'], [598, 'fiskefrikadelle, fiskefrikadeller', { pc: 80 }],
  [1034, 'ansjosfilet, ansjosfileter, ansjoser', { pc: 4 }], [272, 'tofu'], [1664, 'æg, blødkogt æg', { pc: 55 }], [1230, 'æggeblomme, æggeblommer', { pc: 18 }], [215, 'æggehvide, æggehvider', { pc: 35 }],

  // ---- Dairy
  [1052, 'smør, saltet smør', { ml: 0.95 }], [1015, 'usaltet smør', { ml: 0.95 }], [33, 'mælk, letmælk'], [6, 'sødmælk'], [1066, 'minimælk'], [1049, 'skummetmælk'], [32, 'kærnemælk'],
  [1174, 'fløde, piskefløde'], [483, 'madlavningsfløde, madfløde'], [671, 'creme fraiche, cremefraiche, cremefraiche 18 %, creme fraiche 18 %'], [1181, 'cremefraiche 38 %, cremefraiche 38%, creme fraiche 38 %, creme fraiche 38%'],
  [300, 'cremefraiche 9 %, creme fraiche 9 %'], [12, 'yoghurt, yoghurt naturel'], [1764, 'græsk yoghurt, græsk yoghurt 10 %, tyrkisk yoghurt'], [1765, 'græsk yoghurt 2 %'], [1693, 'skyr'],
  [1215, 'flødeost, naturel flødeost, philadelphia'], [1773, 'hvidløgsflødeost'], [1304, 'mascarpone'], [1679, 'hytteost'], [309, 'parmesan, parmesanost, parmigiano, pecorino, pecorino romano, grana padano', { ml: 0.4, some: 10 }],
  [321, 'cheddar', { ml: 0.4, per: { skive: 20 } }], [1768, 'revet ost, revet mozzarella, pizzaost', { ml: 0.4 }], [148, 'ost, skiveost', { per: { skive: 20 } }], [1780, 'vesterhavsost, gammel knas ost'],
  [1299, 'mozzarella, burrata', { pc: 125 }], [97, 'halloumi'], [73, 'feta, fetaost', { ml: 0.5 }], [1775, 'gedeost'], [662, 'kokosmælk', { per: { dåse: 400 } }],

  // ---- Bread, grain, beans, nuts
  [861, 'brød', { pc: 40, per: { skive: 40 } }], [1671, 'rugbrød', { per: { skive: 45 } }], [701, 'toastbrød', { pc: 25, per: { skive: 25 } }], [688, 'flute, flutes, baguette, baguettes', { pc: 250 }],
  [838, 'burgerbolle, burgerboller', { pc: 75 }], [838, 'tortilla, tortillas, tortillas pandekager, tortillapandekager, wraps', { pc: 45 }], [1704, 'pitabrød', { pc: 70 }], [1704, 'naan, naanbrød', { pc: 90 }], [337, 'nachos, tortillachips'],
  [305, 'pasta, spaghetti, tørret spaghetti, macaroni, makaroni, penne, fusilli, rigatoni, tagliatelle, linguine, pastaskruer, pasta orzo, orzo, lasagneplader', { pc: 20, ml: 0.5 }], [305, 'nudler, ramen nudler, ægnudler, risnudler', { per: { pakke: 250, portion: 80 } }],
  [1296, 'gnocchi'], [1296, 'udonnudler, udon', { pc: 200, per: { pakke: 200 } }], [1255, 'rispapir', { pc: 10 }], [1252, 'ris, basmati ris, basmatiris, jasminris, risotto ris, risottoris, sushiris', { ml: 0.85 }], [156, 'brune ris', { ml: 0.85 }],
  [283, 'bulgur, couscous', { ml: 0.75 }], [1724, 'quinoa', { ml: 0.8 }], [1730, 'perlebyg', { ml: 0.8 }], [189, 'hvedekerner, knækkede hvedekerner', { ml: 0.8 }], [59, 'havregryn, finvalset havregryn, grovvalset havregryn', { ml: 0.4 }],
  [1301, 'hvedemel, mel, manitoba hvedemel', { ml: 0.6 }], [61, 'fuldkornshvedemel, grahamsmel', { ml: 0.6 }], [1512, 'durummel', { ml: 0.65 }], [409, 'majsstivelse, maizena', { ml: 0.55 }], [1272, 'kartoffelmel', { ml: 0.7 }],
  [192, 'rasp, pankorasp, panko', { ml: 0.35 }], [319, 'gær'], [1799, 'røde linser', { ml: 0.8 }], [1805, 'belugalinser, beluga linser', { ml: 0.8 }], [1800, 'grønne linser', { ml: 0.8, per: { dåse: 50 } }], [681, 'linser', { ml: 0.8 }],
  [1814, 'sorte bønner', { ml: 0.7, per: { dåse: 240 } }], [1810, 'kidneybønner, røde kidneybønner', { ml: 0.7, per: { dåse: 240 } }], [1812, 'kikærter', { ml: 0.7, per: { dåse: 240 } }],
  [1815, 'hvide bønner, butterbeans, cannellini bønner, cannellinibønner', { ml: 0.7, per: { dåse: 240 } }],
  [806, 'pinjekerner', { ml: 0.6 }], [815, 'cashewnødder', { ml: 0.55 }], [302, 'hasselnødder', { ml: 0.55 }], [35, 'mandler', { ml: 0.55 }], [647, 'valnødder', { ml: 0.45 }], [864, 'peanuts, saltede peanuts, salte ristede peanuts, ristede peanuts, jordnødder', { ml: 0.55, some: 15, per: { håndfuld: 30 } }],
  [1507, 'græskarkerner', { ml: 0.55 }], [438, 'solsikkekerner, hampefrø', { ml: 0.55 }], [370, 'sesamfrø, ristede sesamfrø, sorte og hvide sesamfrø', { ml: 0.6, some: 5 }], [149, 'hørfrø', { ml: 0.65 }], [704, 'kokosmel', { ml: 0.35 }],

  // ---- Fat, sauces, sweet, drinks for cooking
  [1467, 'olivenolie, jomfruolivenolie', { ml: 0.92, some: 10 }], [1483, 'olie, rapsolie, stegeolie, neutral olie, solsikkeolie, chiliolie, chilicrisp, chilli crisp', { ml: 0.92, some: 10 }], [1412, 'sesamolie', { ml: 0.92, some: 5 }], [1440, 'kokosolie', { ml: 0.92 }],
  [1964, 'mayonnaise', { ml: 0.95, some: 15 }], [1957, 'aioli', { ml: 0.95 }], [1968, 'remoulade', { ml: 1 }], [1958, 'pesto, grøn pesto', { ml: 1 }], [1959, 'rød pesto', { ml: 1 }], [1699, 'tahin'], [1162, 'peanutbutter, jordnøddesmør', { ml: 1.1, some: 15 }],
  [1262, 'ketchup, tomatketchup, sriracha, sriracha chilisauce', { ml: 1.1, some: 5 }], [459, 'sød chilisauce, hoisin sauce, hoisinsauce, teriyakisauce, østersauce, barbecuesauce', { ml: 1.2 }],
  [92, 'soja, soya, sort soya, maggi, sojasauce, soyasauce, sojasovs, fishsauce, fiskesauce, worcestershire sauce, worcestershiresauce', { ml: 1.15, some: 10 }], [679, 'miso', { ml: 1.1 }], [470, 'rød karrypasta, karrypasta, red curry paste, tom yum pasta', { ml: 1.1 }],
  [204, 'sennep, dijon sennep, dijonsennep, grov sennep', { ml: 1.05 }], [433, 'sød sennep', { ml: 1.05 }], [226, 'eddike, riseddike, æblecidereddike, hvidvinseddike, rødvinseddike, balsamico, balsamicoeddike'],
  [77, 'sukker, flormelis, perlesukker, vaniljesukker', { ml: 0.85 }], [1414, 'rørsukker', { ml: 0.85 }], [876, 'brun farin, farin', { ml: 0.85 }], [1176, 'honning, akaciehonning', { ml: 1.4, some: 10 }], [1098, 'sirup, ahornsirup', { ml: 1.35 }],
  [1022, 'mørk chokolade, chokolade'], [1256, 'kakao, kakaopulver', { ml: 0.45 }], [164, 'hvidvin, tør hvidvin'], [213, 'rødvin'], [1912, 'mørk øl'], [1905, 'øl, pilsner'],
  [534, 'bouillon, grøntsagsbouillon, oksebouillon, kalvefond, oksefond, fond'], [277, 'hønsebouillon, kyllingebouillon, kyllingefond', { per: { stk: 500 } }], [1253, 'bouillonterning, oksebouillonterning', { pc: 10 }],
  // ---- Herbs by the handful or spoon
  [867, 'koriander', { ml: herbs, pc: 1, some: 5, per: { håndfuld: 10, bundt: 30, stængel: 1 } }], [8, 'persille, bredbladet persille, kruspersille', { ml: herbs, pc: 1, some: 5, per: { håndfuld: 10, bundt: 30, stængel: 1 } }],
  [22, 'dild', { ml: herbs, some: 5, per: { håndfuld: 10, bundt: 30 } }], [930, 'purløg', { ml: herbs, some: 5, per: { håndfuld: 10, bundt: 25 } }], [969, 'karse', { ml: herbs }],
];

/** Has no energy worth counting: water, salt, leavening, dry spices, and herbs Frida does not have. */
export const notCounted = new Set((
  'salt, peber, salt og peber, salt og friskkværnet peber, friskkværnet peber, salt og evt. friskkværnet peber, flagesalt, havsalt, sort peber, hvid peber, vand, kogende vand, koldt vand, stuetempereret vand, lunkent vand, pastavand, kartoffelvand, '
  + 'kogevand, isterninger, bagepulver, natron, kulør, grillspyd, grillspyd af træ, lage, til servering, krydderi, krydderier, krydderurter, mexicansk krydderi, five spice, garam masala, karry, mediumstærk karry, paprika, sød paprika, røget paprika, '
  + 'spidskommen, stødt spidskommen, stødt koriander, korianderfrø, chiliflager, chilipulver, cayenne peber, cayennepeber, sichuan peber, kanel, stødt kanel, kanelstang, kardemomme, stødt kardemomme, gurkemeje, stødt gurkemeje, '
  + 'nellike, stødt nellike, nelliker, hele nelliker, muskatnød, safran, fennikelfrø, laurbærblade, laurbærblad, løgpulver, hvidløgspulver, vanillekorn, vanillekorn af 1 vanillestang, kaffirblade, citrongræs, kapers, oregano, tørret oregano, timian, tørret timian, '
  + 'rosmarin, tørret rosmarin, tørret dild, tørret basilikum, basilikum, thaibasilikum, hellig basilikum, mynte, salvie, estragon, ramsløg'
).split(', '));
