import type { FoodCatalogItem, QuickPickFood } from '../types/nutrition';

export const QUICK_PICK_FOODS: QuickPickFood[] = [
  {
    "id": "qp-chicken",
    "query": "150g Ức gà áp chảo",
    "labelVi": "150g Ức gà áp chảo",
    "labelEn": "150g Grilled Chicken",
    "calories": 248
  },
  {
    "id": "qp-pho",
    "query": "1 tô Phở bò tái",
    "labelVi": "1 tô Phở bò tái",
    "labelEn": "1 bowl Beef Pho",
    "calories": 430
  },
  {
    "id": "qp-rice",
    "query": "1 bát Cơm trắng",
    "labelVi": "1 bát Cơm trắng",
    "labelEn": "1 bowl White Rice",
    "calories": 195
  },
  {
    "id": "qp-egg",
    "query": "2 quả Trứng gà luộc",
    "labelVi": "2 quả Trứng luộc",
    "labelEn": "2 Boiled Eggs",
    "calories": 156
  },
  {
    "id": "qp-whey",
    "query": "1 muỗng Whey Protein",
    "labelVi": "1 muỗng Whey Protein",
    "labelEn": "1 scoop Whey",
    "calories": 120
  },
  {
    "id": "qp-comtam",
    "query": "1 đĩa Cơm tấm sườn bì chả",
    "labelVi": "1 đĩa Cơm tấm",
    "labelEn": "1 plate Broken Rice",
    "calories": 680
  },
  {
    "id": "qp-oats",
    "query": "60g Yến mạch",
    "labelVi": "60g Yến mạch",
    "labelEn": "60g Rolled Oats",
    "calories": 228
  },
  {
    "id": "qp-banana",
    "query": "1 quả Chuối",
    "labelVi": "1 quả Chuối",
    "labelEn": "1 Banana",
    "calories": 105
  }
];

export const FOODS_CATALOG: FoodCatalogItem[] = [
  {
    "id": "pho-bo-tai",
    "nameVi": "Phở bò tái",
    "nameEn": "Beef Pho (Rare Beef)",
    "aliases": [
      "pho bo",
      "pho tai",
      "pho bo chin",
      "beef pho",
      "pho"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (500g)",
    "servingLabelEn": "1 bowl (500g)",
    "gramsPerServing": 500,
    "calories": 430,
    "protein": 26.0,
    "carbs": 56.0,
    "fat": 10.5,
    "fiber": 2.0
  },
  {
    "id": "pho-ga",
    "nameVi": "Phở gà",
    "nameEn": "Chicken Pho",
    "aliases": [
      "pho ga",
      "chicken pho",
      "pho ga ta"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (480g)",
    "servingLabelEn": "1 bowl (480g)",
    "gramsPerServing": 480,
    "calories": 385,
    "protein": 25.0,
    "carbs": 54.0,
    "fat": 7.0,
    "fiber": 1.8
  },
  {
    "id": "bun-bo-hue",
    "nameVi": "Bún bò Huế",
    "nameEn": "Hue Spicy Beef Noodle Soup",
    "aliases": [
      "bun bo hue",
      "bun bo",
      "hue beef noodle"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (550g)",
    "servingLabelEn": "1 bowl (550g)",
    "gramsPerServing": 550,
    "calories": 540,
    "protein": 28.0,
    "carbs": 62.0,
    "fat": 19.0,
    "fiber": 2.5
  },
  {
    "id": "bun-cha-ha-noi",
    "nameVi": "Bún chả Hà Nội",
    "nameEn": "Hanoi Grilled Pork & Vermicelli",
    "aliases": [
      "bun cha",
      "bun cha ha noi",
      "grilled pork vermicelli"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 suất (450g)",
    "servingLabelEn": "1 serving (450g)",
    "gramsPerServing": 450,
    "calories": 560,
    "protein": 27.0,
    "carbs": 66.0,
    "fat": 20.0,
    "fiber": 3.0
  },
  {
    "id": "bun-thit-nuong",
    "nameVi": "Bún thịt nướng",
    "nameEn": "Grilled Pork Vermicelli Bowl",
    "aliases": [
      "bun thit nuong",
      "bun thit nuong cha gio",
      "vermicelli pork"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (420g)",
    "servingLabelEn": "1 bowl (420g)",
    "gramsPerServing": 420,
    "calories": 510,
    "protein": 24.0,
    "carbs": 64.0,
    "fat": 16.5,
    "fiber": 3.5
  },
  {
    "id": "bun-rieu-cua",
    "nameVi": "Bún riêu cua",
    "nameEn": "Vietnamese Crab Noodle Soup",
    "aliases": [
      "bun rieu",
      "bun rieu cua",
      "crab noodle soup"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (500g)",
    "servingLabelEn": "1 bowl (500g)",
    "gramsPerServing": 500,
    "calories": 420,
    "protein": 22.0,
    "carbs": 56.0,
    "fat": 11.5,
    "fiber": 3.0
  },
  {
    "id": "com-tam-suon-bi-cha",
    "nameVi": "Cơm tấm sườn bì chả",
    "nameEn": "Broken Rice with Grilled Pork Chop",
    "aliases": [
      "com tam",
      "com tam suon",
      "com tam suon bi cha",
      "com suon",
      "broken rice"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 đĩa (450g)",
    "servingLabelEn": "1 plate (450g)",
    "gramsPerServing": 450,
    "calories": 680,
    "protein": 33.0,
    "carbs": 82.0,
    "fat": 23.0,
    "fiber": 2.5
  },
  {
    "id": "com-ga-xoi-mo",
    "nameVi": "Cơm gà xối mỡ",
    "nameEn": "Crispy Chicken Fried Rice",
    "aliases": [
      "com ga",
      "com ga xoi mo",
      "chicken rice"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 đĩa (420g)",
    "servingLabelEn": "1 plate (420g)",
    "gramsPerServing": 420,
    "calories": 640,
    "protein": 29.0,
    "carbs": 74.0,
    "fat": 24.0,
    "fiber": 2.0
  },
  {
    "id": "com-rang-dua-bo",
    "nameVi": "Cơm rang dưa bò",
    "nameEn": "Beef & Pickled Mustard Fried Rice",
    "aliases": [
      "com rang",
      "com rang dua bo",
      "com chien dua bo",
      "beef fried rice"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 đĩa (400g)",
    "servingLabelEn": "1 plate (400g)",
    "gramsPerServing": 400,
    "calories": 590,
    "protein": 25.0,
    "carbs": 72.0,
    "fat": 21.0,
    "fiber": 2.5
  },
  {
    "id": "banh-mi-thit-nguoi",
    "nameVi": "Bánh mì thịt nguội",
    "nameEn": "Vietnamese Cold Cut Banh Mi",
    "aliases": [
      "banh mi thit",
      "banh mi thit nguoi",
      "banh mi",
      "banh mi pate"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 ổ (220g)",
    "servingLabelEn": "1 sandwich (220g)",
    "gramsPerServing": 220,
    "calories": 460,
    "protein": 19.0,
    "carbs": 54.0,
    "fat": 18.0,
    "fiber": 3.0
  },
  {
    "id": "banh-mi-op-la",
    "nameVi": "Bánh mì ốp la",
    "nameEn": "Fried Egg Banh Mi",
    "aliases": [
      "banh mi trung",
      "banh mi op la",
      "egg banh mi"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 ổ (200g)",
    "servingLabelEn": "1 sandwich (200g)",
    "gramsPerServing": 200,
    "calories": 410,
    "protein": 16.0,
    "carbs": 50.0,
    "fat": 15.5,
    "fiber": 2.5
  },
  {
    "id": "banh-mi-ga-xe",
    "nameVi": "Bánh mì gà xé",
    "nameEn": "Shredded Chicken Banh Mi",
    "aliases": [
      "banh mi ga",
      "banh mi ga xe",
      "chicken banh mi"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 ổ (210g)",
    "servingLabelEn": "1 sandwich (210g)",
    "gramsPerServing": 210,
    "calories": 395,
    "protein": 23.0,
    "carbs": 49.0,
    "fat": 11.0,
    "fiber": 2.8
  },
  {
    "id": "banh-cuon",
    "nameVi": "Bánh cuốn nhân thịt",
    "nameEn": "Steamed Rice Rolls with Pork",
    "aliases": [
      "banh cuon",
      "banh cuon nong",
      "steamed rice rolls"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 đĩa (280g)",
    "servingLabelEn": "1 plate (280g)",
    "gramsPerServing": 280,
    "calories": 370,
    "protein": 15.0,
    "carbs": 52.0,
    "fat": 11.0,
    "fiber": 1.5
  },
  {
    "id": "xoi-xeo",
    "nameVi": "Xôi xéo",
    "nameEn": "Sticky Rice with Mung Bean & Shallots",
    "aliases": [
      "xoi xeo",
      "xoi",
      "sticky rice"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 gói (220g)",
    "servingLabelEn": "1 serving (220g)",
    "gramsPerServing": 220,
    "calories": 420,
    "protein": 10.5,
    "carbs": 68.0,
    "fat": 11.5,
    "fiber": 3.0
  },
  {
    "id": "xoi-ga",
    "nameVi": "Xôi gà xé",
    "nameEn": "Sticky Rice with Shredded Chicken",
    "aliases": [
      "xoi ga",
      "xoi ga xe",
      "chicken sticky rice"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 phần (260g)",
    "servingLabelEn": "1 serving (260g)",
    "gramsPerServing": 260,
    "calories": 485,
    "protein": 24.0,
    "carbs": 66.0,
    "fat": 13.0,
    "fiber": 2.0
  },
  {
    "id": "hu-tieu-nam-vang",
    "nameVi": "Hủ tiếu Nam Vang",
    "nameEn": "Nam Vang Pork & Shrimp Noodle Soup",
    "aliases": [
      "hu tieu",
      "hu tieu nam vang",
      "hu tieu kho"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (480g)",
    "servingLabelEn": "1 bowl (480g)",
    "gramsPerServing": 480,
    "calories": 445,
    "protein": 24.0,
    "carbs": 58.0,
    "fat": 12.5,
    "fiber": 2.0
  },
  {
    "id": "mi-quang",
    "nameVi": "Mì Quảng",
    "nameEn": "Quang Style Turmeric Noodles",
    "aliases": [
      "mi quang",
      "my quang",
      "quang noodles"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (450g)",
    "servingLabelEn": "1 bowl (450g)",
    "gramsPerServing": 450,
    "calories": 490,
    "protein": 25.0,
    "carbs": 59.0,
    "fat": 16.5,
    "fiber": 2.8
  },
  {
    "id": "banh-xeo",
    "nameVi": "Bánh xèo tôm thịt",
    "nameEn": "Vietnamese Crispy Savory Pancake",
    "aliases": [
      "banh xeo",
      "banh xeo tom thit",
      "crispy pancake"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 cái (260g)",
    "servingLabelEn": "1 pancake (260g)",
    "gramsPerServing": 260,
    "calories": 450,
    "protein": 17.0,
    "carbs": 46.0,
    "fat": 22.0,
    "fiber": 3.0
  },
  {
    "id": "goi-cuon-tom-thit",
    "nameVi": "Gỏi cuốn tôm thịt",
    "nameEn": "Fresh Shrimp & Pork Spring Rolls",
    "aliases": [
      "goi cuon",
      "goi cuon tom thit",
      "spring rolls",
      "fresh spring roll"
    ],
    "category": "vietnamese",
    "servingLabelVi": "2 cuốn (180g)",
    "servingLabelEn": "2 rolls (180g)",
    "gramsPerServing": 180,
    "calories": 215,
    "protein": 14.0,
    "carbs": 29.0,
    "fat": 4.5,
    "fiber": 2.2
  },
  {
    "id": "chao-ga",
    "nameVi": "Cháo gà",
    "nameEn": "Vietnamese Chicken Rice Porridge",
    "aliases": [
      "chao ga",
      "chao",
      "chicken porridge",
      "congee"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (400g)",
    "servingLabelEn": "1 bowl (400g)",
    "gramsPerServing": 400,
    "calories": 290,
    "protein": 19.0,
    "carbs": 39.0,
    "fat": 6.0,
    "fiber": 1.2
  },
  {
    "id": "mi-goi-trung",
    "nameVi": "Mì gói trứng",
    "nameEn": "Instant Noodles with Egg",
    "aliases": [
      "mi goi",
      "mi tom",
      "mi tom trung",
      "mi goi trung",
      "instant noodles"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (350g)",
    "servingLabelEn": "1 bowl (350g)",
    "gramsPerServing": 350,
    "calories": 435,
    "protein": 14.5,
    "carbs": 54.0,
    "fat": 17.5,
    "fiber": 2.0
  },
  {
    "id": "bun-dau-mam-tom",
    "nameVi": "Bún đậu mắm tôm",
    "nameEn": "Vermicelli with Fried Tofu & Pork",
    "aliases": [
      "bun dau",
      "bun dau mam tom"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 mẹt (450g)",
    "servingLabelEn": "1 platter (450g)",
    "gramsPerServing": 450,
    "calories": 650,
    "protein": 28.0,
    "carbs": 64.0,
    "fat": 30.0,
    "fiber": 3.5
  },
  {
    "id": "canh-chua-ca-loc",
    "nameVi": "Canh chua cá lóc",
    "nameEn": "Sweet & Sour Fish Soup",
    "aliases": [
      "canh chua",
      "canh chua ca",
      "canh chua ca loc"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (350g)",
    "servingLabelEn": "1 bowl (350g)",
    "gramsPerServing": 350,
    "calories": 210,
    "protein": 21.0,
    "carbs": 16.0,
    "fat": 6.5,
    "fiber": 2.4
  },
  {
    "id": "thit-kho-tau",
    "nameVi": "Thịt kho tàu (trứng)",
    "nameEn": "Caramelized Pork Belly & Egg",
    "aliases": [
      "thit kho tau",
      "thit kho trung",
      "braised pork belly"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 phần (200g)",
    "servingLabelEn": "1 serving (200g)",
    "gramsPerServing": 200,
    "calories": 380,
    "protein": 21.0,
    "carbs": 9.0,
    "fat": 29.0,
    "fiber": 0.2
  },
  {
    "id": "cha-gio-ram",
    "nameVi": "Chả giò chiên (Nem rán)",
    "nameEn": "Crispy Fried Spring Rolls",
    "aliases": [
      "cha gio",
      "nem ran",
      "fried spring roll"
    ],
    "category": "vietnamese",
    "servingLabelVi": "3 cuốn (150g)",
    "servingLabelEn": "3 rolls (150g)",
    "gramsPerServing": 150,
    "calories": 330,
    "protein": 11.0,
    "carbs": 29.0,
    "fat": 19.0,
    "fiber": 1.8
  },
  {
    "id": "bo-ne-bit-tet",
    "nameVi": "Bò né bít tết (có bánh mì)",
    "nameEn": "Vietnamese Sizzling Steak & Egg",
    "aliases": [
      "bo ne",
      "bo bit tet",
      "sizzling steak"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 chảo (320g)",
    "servingLabelEn": "1 skillet (320g)",
    "gramsPerServing": 320,
    "calories": 580,
    "protein": 34.0,
    "carbs": 42.0,
    "fat": 29.0,
    "fiber": 2.0
  },
  {
    "id": "uc-ga-ap-chao",
    "nameVi": "Ức gà áp chảo",
    "nameEn": "Grilled Chicken Breast",
    "aliases": [
      "uc ga",
      "uc ga ap chao",
      "uc ga nuong",
      "chicken breast",
      "ga uc",
      "grilled chicken"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 165,
    "protein": 31.0,
    "carbs": 0.0,
    "fat": 3.6,
    "fiber": 0.0
  },
  {
    "id": "uc-ga-luoc",
    "nameVi": "Ức gà luộc",
    "nameEn": "Boiled Chicken Breast",
    "aliases": [
      "uc ga luoc",
      "ga luoc",
      "boiled chicken breast"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 150,
    "protein": 29.5,
    "carbs": 0.0,
    "fat": 3.0,
    "fiber": 0.0
  },
  {
    "id": "dui-ga-nuong",
    "nameVi": "Đùi gà nướng (bỏ da)",
    "nameEn": "Roasted Chicken Thigh (Skinless)",
    "aliases": [
      "dui ga",
      "dui ga nuong",
      "chicken thigh",
      "chicken drumstick"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 185,
    "protein": 25.0,
    "carbs": 0.5,
    "fat": 9.0,
    "fiber": 0.0
  },
  {
    "id": "thit-bo-nac",
    "nameVi": "Thịt bò nạc áp chảo",
    "nameEn": "Lean Beef Steak",
    "aliases": [
      "thit bo",
      "thit bo nac",
      "bo bit tet",
      "beef steak",
      "lean beef",
      "steak"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 215,
    "protein": 27.0,
    "carbs": 0.0,
    "fat": 11.5,
    "fiber": 0.0
  },
  {
    "id": "thit-heo-nac-luoc",
    "nameVi": "Thịt heo nạc luộc",
    "nameEn": "Boiled Lean Pork Loin",
    "aliases": [
      "thit heo",
      "thit heo nac",
      "thit lon nac",
      "lean pork",
      "pork loin"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 195,
    "protein": 26.5,
    "carbs": 0.0,
    "fat": 9.5,
    "fiber": 0.0
  },
  {
    "id": "ca-hoi-ap-chao",
    "nameVi": "Cá hồi áp chảo",
    "nameEn": "Pan-Seared Salmon",
    "aliases": [
      "ca hoi",
      "ca hoi ap chao",
      "ca hoi nuong",
      "salmon",
      "grilled salmon"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 208,
    "protein": 20.4,
    "carbs": 0.0,
    "fat": 13.4,
    "fiber": 0.0
  },
  {
    "id": "ca-ngu-dong-hop",
    "nameVi": "Cá ngừ ngâm nước (đóng hộp)",
    "nameEn": "Canned Tuna in Water",
    "aliases": [
      "ca ngu",
      "ca ngu dong hop",
      "tuna",
      "canned tuna"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 116,
    "protein": 26.0,
    "carbs": 0.0,
    "fat": 0.8,
    "fiber": 0.0
  },
  {
    "id": "ca-basa-ro-phi",
    "nameVi": "Cá phi lê hấp / áp chảo",
    "nameEn": "Tilapia / Basa Fish Fillet",
    "aliases": [
      "ca basa",
      "ca ro phi",
      "ca phi le",
      "tilapia",
      "basa",
      "white fish"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 128,
    "protein": 22.0,
    "carbs": 0.0,
    "fat": 3.8,
    "fiber": 0.0
  },
  {
    "id": "tom-luoc",
    "nameVi": "Tôm luộc bóc vỏ",
    "nameEn": "Boiled Shrimp",
    "aliases": [
      "tom",
      "tom luoc",
      "tom hap",
      "shrimp",
      "prawns"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 99,
    "protein": 21.0,
    "carbs": 0.2,
    "fat": 1.1,
    "fiber": 0.0
  },
  {
    "id": "trung-ga-luoc",
    "nameVi": "Trứng gà luộc",
    "nameEn": "Boiled Egg",
    "aliases": [
      "trung ga",
      "trung luoc",
      "trung ga luoc",
      "boiled egg",
      "egg",
      "trung"
    ],
    "category": "protein",
    "servingLabelVi": "1 quả (50g)",
    "servingLabelEn": "1 large egg (50g)",
    "gramsPerServing": 50,
    "calories": 78,
    "protein": 6.3,
    "carbs": 0.6,
    "fat": 5.3,
    "fiber": 0.0
  },
  {
    "id": "trung-op-la",
    "nameVi": "Trứng ốp la",
    "nameEn": "Fried Egg",
    "aliases": [
      "trung op la",
      "op la",
      "trung chien",
      "fried egg"
    ],
    "category": "protein",
    "servingLabelVi": "1 quả (55g)",
    "servingLabelEn": "1 egg (55g)",
    "gramsPerServing": 55,
    "calories": 105,
    "protein": 6.5,
    "carbs": 0.6,
    "fat": 8.2,
    "fiber": 0.0
  },
  {
    "id": "long-trang-trung",
    "nameVi": "Lòng trắng trứng",
    "nameEn": "Egg Whites",
    "aliases": [
      "long trang trung",
      "egg white",
      "egg whites"
    ],
    "category": "protein",
    "servingLabelVi": "100g (~3 lòng trắng)",
    "servingLabelEn": "100g (~3 whites)",
    "gramsPerServing": 100,
    "calories": 52,
    "protein": 11.0,
    "carbs": 0.7,
    "fat": 0.2,
    "fiber": 0.0
  },
  {
    "id": "dau-phu-trang",
    "nameVi": "Đậu phụ trắng",
    "nameEn": "Firm Tofu",
    "aliases": [
      "dau phu",
      "dau hu",
      "tofu",
      "dau phu trang"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 83,
    "protein": 8.5,
    "carbs": 2.0,
    "fat": 4.8,
    "fiber": 0.8
  },
  {
    "id": "whey-protein",
    "nameVi": "Whey Protein Isolate",
    "nameEn": "Whey Protein Shake",
    "aliases": [
      "whey",
      "whey protein",
      "protein shake",
      "sua whey",
      "whey isolate"
    ],
    "category": "protein",
    "servingLabelVi": "1 muỗng (30g)",
    "servingLabelEn": "1 scoop (30g)",
    "gramsPerServing": 30,
    "calories": 120,
    "protein": 25.0,
    "carbs": 2.5,
    "fat": 1.0,
    "fiber": 0.5
  },
  {
    "id": "sua-chua-hy-lap",
    "nameVi": "Sữa chua Hy Lạp không đường",
    "nameEn": "Plain Greek Yogurt",
    "aliases": [
      "sua chua hy lap",
      "greek yogurt",
      "yogurt"
    ],
    "category": "protein",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 100,
    "protein": 15.0,
    "carbs": 6.0,
    "fat": 1.5,
    "fiber": 0.0
  },
  {
    "id": "gio-lua",
    "nameVi": "Giò lụa (Chả lụa)",
    "nameEn": "Vietnamese Pork Roll",
    "aliases": [
      "gio lua",
      "cha lua",
      "pork roll"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 215,
    "protein": 20.0,
    "carbs": 2.0,
    "fat": 14.0,
    "fiber": 0.0
  },
  {
    "id": "suon-cot-let-nuong",
    "nameVi": "Sườn cốt lết nướng",
    "nameEn": "Grilled Pork Chop",
    "aliases": [
      "suon nuong",
      "suon cot let",
      "pork chop"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 242,
    "protein": 24.0,
    "carbs": 3.5,
    "fat": 14.5,
    "fiber": 0.0
  },
  {
    "id": "muc-hap",
    "nameVi": "Mực hấp gừng",
    "nameEn": "Steamed Squid",
    "aliases": [
      "muc",
      "muc hap",
      "squid",
      "calamari"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 92,
    "protein": 15.6,
    "carbs": 3.1,
    "fat": 1.4,
    "fiber": 0.0
  },
  {
    "id": "com-trang",
    "nameVi": "Cơm trắng",
    "nameEn": "Steamed White Rice",
    "aliases": [
      "com trang",
      "com",
      "white rice",
      "steamed rice",
      "rice"
    ],
    "category": "carbs",
    "servingLabelVi": "1 bát (150g)",
    "servingLabelEn": "1 bowl (150g)",
    "gramsPerServing": 150,
    "calories": 195,
    "protein": 4.0,
    "carbs": 42.5,
    "fat": 0.4,
    "fiber": 0.6
  },
  {
    "id": "com-gao-lut",
    "nameVi": "Cơm gạo lứt",
    "nameEn": "Cooked Brown Rice",
    "aliases": [
      "com gao lut",
      "gao lut",
      "brown rice"
    ],
    "category": "carbs",
    "servingLabelVi": "1 bát (150g)",
    "servingLabelEn": "1 bowl (150g)",
    "gramsPerServing": 150,
    "calories": 175,
    "protein": 4.2,
    "carbs": 36.0,
    "fat": 1.4,
    "fiber": 2.7
  },
  {
    "id": "khoai-lang-luoc",
    "nameVi": "Khoai lang luộc",
    "nameEn": "Boiled Sweet Potato",
    "aliases": [
      "khoai lang",
      "khoai lang luoc",
      "khoai lang nuong",
      "sweet potato"
    ],
    "category": "carbs",
    "servingLabelVi": "1 củ vừa (150g)",
    "servingLabelEn": "1 medium (150g)",
    "gramsPerServing": 150,
    "calories": 129,
    "protein": 2.4,
    "carbs": 30.0,
    "fat": 0.2,
    "fiber": 4.5
  },
  {
    "id": "khoai-tay-luoc",
    "nameVi": "Khoai tây luộc",
    "nameEn": "Boiled Potato",
    "aliases": [
      "khoai tay",
      "khoai tay luoc",
      "potato",
      "boiled potato"
    ],
    "category": "carbs",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 130,
    "protein": 3.0,
    "carbs": 30.0,
    "fat": 0.2,
    "fiber": 2.7
  },
  {
    "id": "yen-mach",
    "nameVi": "Yến mạch cán dẹt (khô)",
    "nameEn": "Rolled Oats (Dry)",
    "aliases": [
      "yen mach",
      "chao yen mach",
      "oats",
      "oatmeal",
      "rolled oats"
    ],
    "category": "carbs",
    "servingLabelVi": "50g",
    "servingLabelEn": "50g",
    "gramsPerServing": 50,
    "calories": 190,
    "protein": 6.8,
    "carbs": 33.5,
    "fat": 3.5,
    "fiber": 5.0
  },
  {
    "id": "banh-mi-nguyen-cam",
    "nameVi": "Bánh mì nguyên cám",
    "nameEn": "Whole Wheat Bread",
    "aliases": [
      "banh mi nguyen cam",
      "banh mi den",
      "whole wheat bread",
      "toast"
    ],
    "category": "carbs",
    "servingLabelVi": "2 lát (65g)",
    "servingLabelEn": "2 slices (65g)",
    "gramsPerServing": 65,
    "calories": 165,
    "protein": 7.0,
    "carbs": 29.0,
    "fat": 2.4,
    "fiber": 4.2
  },
  {
    "id": "banh-mi-goi-sandwich",
    "nameVi": "Bánh mì sandwich trắng",
    "nameEn": "White Sandwich Bread",
    "aliases": [
      "banh mi sandwich",
      "sandwich bread",
      "white bread"
    ],
    "category": "carbs",
    "servingLabelVi": "2 lát (60g)",
    "servingLabelEn": "2 slices (60g)",
    "gramsPerServing": 60,
    "calories": 160,
    "protein": 5.0,
    "carbs": 30.0,
    "fat": 2.0,
    "fiber": 1.5
  },
  {
    "id": "bun-tuoi",
    "nameVi": "Bún tươi",
    "nameEn": "Fresh Rice Vermicelli",
    "aliases": [
      "bun tuoi",
      "bun",
      "rice vermicelli"
    ],
    "category": "carbs",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 165,
    "protein": 3.0,
    "carbs": 37.5,
    "fat": 0.3,
    "fiber": 1.0
  },
  {
    "id": "mi-y-pasta",
    "nameVi": "Mì Ý luộc (Pasta)",
    "nameEn": "Cooked Pasta / Spaghetti",
    "aliases": [
      "mi y",
      "pasta",
      "spaghetti",
      "nui luoc"
    ],
    "category": "carbs",
    "servingLabelVi": "150g (chín)",
    "servingLabelEn": "150g (cooked)",
    "gramsPerServing": 150,
    "calories": 220,
    "protein": 8.0,
    "carbs": 43.0,
    "fat": 1.4,
    "fiber": 2.5
  },
  {
    "id": "ngo-luoc",
    "nameVi": "Ngô ngọt luộc (Bắp)",
    "nameEn": "Boiled Sweet Corn",
    "aliases": [
      "ngo luoc",
      "bap luoc",
      "ngo ngot",
      "corn",
      "sweet corn"
    ],
    "category": "carbs",
    "servingLabelVi": "1 trái (160g)",
    "servingLabelEn": "1 ear (160g)",
    "gramsPerServing": 160,
    "calories": 154,
    "protein": 5.0,
    "carbs": 33.0,
    "fat": 1.8,
    "fiber": 3.8
  },
  {
    "id": "granola-ngu-coc",
    "nameVi": "Granola ngũ cốc",
    "nameEn": "Crunchy Granola",
    "aliases": [
      "granola",
      "ngu coc",
      "cereal"
    ],
    "category": "carbs",
    "servingLabelVi": "45g",
    "servingLabelEn": "45g",
    "gramsPerServing": 45,
    "calories": 205,
    "protein": 5.5,
    "carbs": 29.0,
    "fat": 7.5,
    "fiber": 3.5
  },
  {
    "id": "hat-diem-mach-quinoa",
    "nameVi": "Hạt diêm mạch (Quinoa chín)",
    "nameEn": "Cooked Quinoa",
    "aliases": [
      "quinoa",
      "diem mach"
    ],
    "category": "carbs",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 180,
    "protein": 6.6,
    "carbs": 32.0,
    "fat": 2.8,
    "fiber": 4.2
  },
  {
    "id": "bong-cai-xanh",
    "nameVi": "Bông cải xanh luộc (Súp lơ)",
    "nameEn": "Steamed Broccoli",
    "aliases": [
      "bong cai xanh",
      "sup lo xanh",
      "broccoli"
    ],
    "category": "vegetables",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 35,
    "protein": 2.4,
    "carbs": 7.2,
    "fat": 0.4,
    "fiber": 3.3
  },
  {
    "id": "rau-muong-xao-toi",
    "nameVi": "Rau muống xào tỏi",
    "nameEn": "Stir-Fried Morning Glory with Garlic",
    "aliases": [
      "rau muong",
      "rau muong xao",
      "rau muong xao toi",
      "morning glory"
    ],
    "category": "vegetables",
    "servingLabelVi": "1 đĩa (180g)",
    "servingLabelEn": "1 plate (180g)",
    "gramsPerServing": 180,
    "calories": 120,
    "protein": 4.0,
    "carbs": 9.0,
    "fat": 7.5,
    "fiber": 3.8
  },
  {
    "id": "rau-cai-luoc",
    "nameVi": "Rau cải xanh luộc",
    "nameEn": "Boiled Mustard Greens",
    "aliases": [
      "rau cai",
      "rau luoc",
      "cai thia",
      "cai ngot",
      "boiled greens",
      "vegetables"
    ],
    "category": "vegetables",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 32,
    "protein": 3.2,
    "carbs": 5.5,
    "fat": 0.4,
    "fiber": 3.2
  },
  {
    "id": "salad-uc-ga",
    "nameVi": "Salad ức gà rau trộn",
    "nameEn": "Grilled Chicken Salad",
    "aliases": [
      "salad uc ga",
      "salad ga",
      "chicken salad",
      "salad"
    ],
    "category": "vegetables",
    "servingLabelVi": "1 tô (280g)",
    "servingLabelEn": "1 bowl (280g)",
    "gramsPerServing": 280,
    "calories": 285,
    "protein": 32.0,
    "carbs": 14.0,
    "fat": 11.0,
    "fiber": 4.5
  },
  {
    "id": "dua-chuot",
    "nameVi": "Dưa chuột (Dưa leo)",
    "nameEn": "Fresh Cucumber",
    "aliases": [
      "dua chuot",
      "dua leo",
      "cucumber"
    ],
    "category": "vegetables",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 23,
    "protein": 1.0,
    "carbs": 5.4,
    "fat": 0.2,
    "fiber": 0.8
  },
  {
    "id": "ca-chua",
    "nameVi": "Cà chua tươi",
    "nameEn": "Fresh Tomato",
    "aliases": [
      "ca chua",
      "tomato"
    ],
    "category": "vegetables",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 27,
    "protein": 1.3,
    "carbs": 5.8,
    "fat": 0.3,
    "fiber": 1.8
  },
  {
    "id": "kim-chi",
    "nameVi": "Kim chi cải thảo",
    "nameEn": "Kimchi",
    "aliases": [
      "kim chi",
      "kimchi"
    ],
    "category": "vegetables",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 23,
    "protein": 1.6,
    "carbs": 4.0,
    "fat": 0.4,
    "fiber": 1.6
  },
  {
    "id": "bi-do-hap",
    "nameVi": "Bí đỏ hấp",
    "nameEn": "Steamed Pumpkin",
    "aliases": [
      "bi do",
      "pumpkin"
    ],
    "category": "vegetables",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 40,
    "protein": 1.5,
    "carbs": 9.8,
    "fat": 0.2,
    "fiber": 1.8
  },
  {
    "id": "dau-co-ve-luoc",
    "nameVi": "Đậu cô ve luộc",
    "nameEn": "Steamed Green Beans",
    "aliases": [
      "dau co ve",
      "green beans"
    ],
    "category": "vegetables",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 31,
    "protein": 1.8,
    "carbs": 7.0,
    "fat": 0.2,
    "fiber": 2.7
  },
  {
    "id": "chuoi",
    "nameVi": "Chuối tiêu",
    "nameEn": "Banana",
    "aliases": [
      "chuoi",
      "chuoi tieu",
      "banana"
    ],
    "category": "fruits",
    "servingLabelVi": "1 quả (115g)",
    "servingLabelEn": "1 medium (115g)",
    "gramsPerServing": 115,
    "calories": 105,
    "protein": 1.3,
    "carbs": 27.0,
    "fat": 0.4,
    "fiber": 3.1
  },
  {
    "id": "tao",
    "nameVi": "Táo tươi",
    "nameEn": "Apple",
    "aliases": [
      "tao",
      "qua tao",
      "apple"
    ],
    "category": "fruits",
    "servingLabelVi": "1 quả (180g)",
    "servingLabelEn": "1 medium (180g)",
    "gramsPerServing": 180,
    "calories": 95,
    "protein": 0.5,
    "carbs": 25.0,
    "fat": 0.3,
    "fiber": 4.4
  },
  {
    "id": "cam-tuoi",
    "nameVi": "Cam tươi",
    "nameEn": "Orange",
    "aliases": [
      "cam",
      "qua cam",
      "orange"
    ],
    "category": "fruits",
    "servingLabelVi": "1 quả (140g)",
    "servingLabelEn": "1 medium (140g)",
    "gramsPerServing": 140,
    "calories": 65,
    "protein": 1.3,
    "carbs": 16.0,
    "fat": 0.2,
    "fiber": 3.2
  },
  {
    "id": "dua-hau",
    "nameVi": "Dưa hấu",
    "nameEn": "Watermelon",
    "aliases": [
      "dua hau",
      "watermelon"
    ],
    "category": "fruits",
    "servingLabelVi": "200g",
    "servingLabelEn": "200g",
    "gramsPerServing": 200,
    "calories": 60,
    "protein": 1.2,
    "carbs": 15.0,
    "fat": 0.3,
    "fiber": 0.8
  },
  {
    "id": "thanh-long",
    "nameVi": "Thanh long",
    "nameEn": "Dragon Fruit",
    "aliases": [
      "thanh long",
      "dragon fruit"
    ],
    "category": "fruits",
    "servingLabelVi": "200g",
    "servingLabelEn": "200g",
    "gramsPerServing": 200,
    "calories": 104,
    "protein": 2.2,
    "carbs": 24.0,
    "fat": 0.6,
    "fiber": 5.0
  },
  {
    "id": "xoai-chin",
    "nameVi": "Xoài chín",
    "nameEn": "Ripe Mango",
    "aliases": [
      "xoai",
      "xoai chin",
      "mango"
    ],
    "category": "fruits",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 90,
    "protein": 1.2,
    "carbs": 22.5,
    "fat": 0.6,
    "fiber": 2.4
  },
  {
    "id": "qua-bo",
    "nameVi": "Quả bơ",
    "nameEn": "Avocado",
    "aliases": [
      "qua bo",
      "bo",
      "avocado"
    ],
    "category": "fruits",
    "servingLabelVi": "100g (~1/2 quả)",
    "servingLabelEn": "100g (~1/2 avocado)",
    "gramsPerServing": 100,
    "calories": 160,
    "protein": 2.0,
    "carbs": 8.5,
    "fat": 14.7,
    "fiber": 6.7
  },
  {
    "id": "dau-tay",
    "nameVi": "Dâu tây",
    "nameEn": "Strawberries",
    "aliases": [
      "dau tay",
      "strawberry",
      "strawberries"
    ],
    "category": "fruits",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 48,
    "protein": 1.0,
    "carbs": 11.5,
    "fat": 0.4,
    "fiber": 3.0
  },
  {
    "id": "oi-tuoi",
    "nameVi": "Ổi tươi",
    "nameEn": "Guava",
    "aliases": [
      "oi",
      "qua oi",
      "guava"
    ],
    "category": "fruits",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 102,
    "protein": 3.8,
    "carbs": 21.5,
    "fat": 1.4,
    "fiber": 8.1
  },
  {
    "id": "viet-quat",
    "nameVi": "Việt quất (Blueberries)",
    "nameEn": "Blueberries",
    "aliases": [
      "viet quat",
      "blueberry",
      "blueberries"
    ],
    "category": "fruits",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 57,
    "protein": 0.7,
    "carbs": 14.5,
    "fat": 0.3,
    "fiber": 2.4
  },
  {
    "id": "hanh-nhan",
    "nameVi": "Hạt hạnh nhân rang",
    "nameEn": "Roasted Almonds",
    "aliases": [
      "hanh nhan",
      "almonds",
      "almond"
    ],
    "category": "fats",
    "servingLabelVi": "30g (~23 hạt)",
    "servingLabelEn": "30g (~23 almonds)",
    "gramsPerServing": 30,
    "calories": 175,
    "protein": 6.3,
    "carbs": 6.0,
    "fat": 15.2,
    "fiber": 3.6
  },
  {
    "id": "oc-cho",
    "nameVi": "Hạt óc chó",
    "nameEn": "Walnuts",
    "aliases": [
      "oc cho",
      "hat oc cho",
      "walnuts",
      "walnut"
    ],
    "category": "fats",
    "servingLabelVi": "30g",
    "servingLabelEn": "30g",
    "gramsPerServing": 30,
    "calories": 196,
    "protein": 4.6,
    "carbs": 4.1,
    "fat": 19.6,
    "fiber": 2.0
  },
  {
    "id": "hat-dieu",
    "nameVi": "Hạt điều rang",
    "nameEn": "Roasted Cashews",
    "aliases": [
      "hat dieu",
      "cashews",
      "cashew"
    ],
    "category": "fats",
    "servingLabelVi": "30g",
    "servingLabelEn": "30g",
    "gramsPerServing": 30,
    "calories": 168,
    "protein": 5.2,
    "carbs": 9.0,
    "fat": 13.8,
    "fiber": 1.0
  },
  {
    "id": "bo-dau-phong",
    "nameVi": "Bơ đậu phộng",
    "nameEn": "Peanut Butter",
    "aliases": [
      "bo dau phong",
      "peanut butter",
      "bo lac"
    ],
    "category": "fats",
    "servingLabelVi": "2 muỗng (32g)",
    "servingLabelEn": "2 tbsp (32g)",
    "gramsPerServing": 32,
    "calories": 190,
    "protein": 7.5,
    "carbs": 6.8,
    "fat": 16.0,
    "fiber": 2.2
  },
  {
    "id": "dau-o-liu",
    "nameVi": "Dầu ô liu nguyên chất",
    "nameEn": "Extra Virgin Olive Oil",
    "aliases": [
      "dau o liu",
      "dau oliu",
      "olive oil"
    ],
    "category": "fats",
    "servingLabelVi": "1 muỗng canh (14g)",
    "servingLabelEn": "1 tbsp (14g)",
    "gramsPerServing": 14,
    "calories": 120,
    "protein": 0.0,
    "carbs": 0.0,
    "fat": 14.0,
    "fiber": 0.0
  },
  {
    "id": "hat-chia",
    "nameVi": "Hạt chia",
    "nameEn": "Chia Seeds",
    "aliases": [
      "hat chia",
      "chia seeds"
    ],
    "category": "fats",
    "servingLabelVi": "20g",
    "servingLabelEn": "20g",
    "gramsPerServing": 20,
    "calories": 97,
    "protein": 3.3,
    "carbs": 8.4,
    "fat": 6.2,
    "fiber": 6.8
  },
  {
    "id": "pho-mai-cheddar",
    "nameVi": "Phô mai lát (Cheddar)",
    "nameEn": "Cheddar Cheese Slice",
    "aliases": [
      "pho mai",
      "cheese",
      "cheddar"
    ],
    "category": "fats",
    "servingLabelVi": "1 lát (28g)",
    "servingLabelEn": "1 slice (28g)",
    "gramsPerServing": 28,
    "calories": 113,
    "protein": 7.0,
    "carbs": 0.4,
    "fat": 9.3,
    "fiber": 0.0
  },
  {
    "id": "dau-phong-rang",
    "nameVi": "Đậu phộng rang (Lạc rang)",
    "nameEn": "Roasted Peanuts",
    "aliases": [
      "dau phong",
      "lac rang",
      "peanuts"
    ],
    "category": "fats",
    "servingLabelVi": "30g",
    "servingLabelEn": "30g",
    "gramsPerServing": 30,
    "calories": 176,
    "protein": 7.3,
    "carbs": 6.2,
    "fat": 14.9,
    "fiber": 2.5
  },
  {
    "id": "sua-tuoi-khong-duong",
    "nameVi": "Sữa tươi không đường",
    "nameEn": "Unsweetened Fresh Milk",
    "aliases": [
      "sua tuoi khong duong",
      "sua khong duong",
      "fresh milk",
      "milk"
    ],
    "category": "drinks",
    "servingLabelVi": "1 hộp (220ml)",
    "servingLabelEn": "1 carton (220ml)",
    "gramsPerServing": 220,
    "calories": 135,
    "protein": 7.0,
    "carbs": 10.5,
    "fat": 7.2,
    "fiber": 0.0
  },
  {
    "id": "sua-tuoi-co-duong",
    "nameVi": "Sữa tươi có đường",
    "nameEn": "Sweetened Fresh Milk",
    "aliases": [
      "sua tuoi co duong",
      "sua tuoi",
      "sweetened milk"
    ],
    "category": "drinks",
    "servingLabelVi": "1 hộp (220ml)",
    "servingLabelEn": "1 carton (220ml)",
    "gramsPerServing": 220,
    "calories": 165,
    "protein": 6.6,
    "carbs": 18.0,
    "fat": 7.2,
    "fiber": 0.0
  },
  {
    "id": "sua-dau-nanh",
    "nameVi": "Sữa đậu nành",
    "nameEn": "Soy Milk",
    "aliases": [
      "sua dau nanh",
      "dau nanh",
      "soy milk"
    ],
    "category": "drinks",
    "servingLabelVi": "1 ly (250ml)",
    "servingLabelEn": "1 cup (250ml)",
    "gramsPerServing": 250,
    "calories": 110,
    "protein": 7.5,
    "carbs": 10.5,
    "fat": 4.0,
    "fiber": 1.0
  },
  {
    "id": "ca-phe-den-da",
    "nameVi": "Cà phê đen đá (ít đường)",
    "nameEn": "Iced Black Coffee",
    "aliases": [
      "ca phe den",
      "cafe den",
      "ca phe den da",
      "black coffee",
      "americano"
    ],
    "category": "drinks",
    "servingLabelVi": "1 ly (200ml)",
    "servingLabelEn": "1 cup (200ml)",
    "gramsPerServing": 200,
    "calories": 35,
    "protein": 0.4,
    "carbs": 8.0,
    "fat": 0.1,
    "fiber": 0.0
  },
  {
    "id": "ca-phe-sua-da",
    "nameVi": "Cà phê sữa đá",
    "nameEn": "Vietnamese Iced Milk Coffee",
    "aliases": [
      "ca phe sua da",
      "ca phe sua",
      "cafe sua da",
      "iced milk coffee",
      "latte"
    ],
    "category": "drinks",
    "servingLabelVi": "1 ly (250ml)",
    "servingLabelEn": "1 cup (250ml)",
    "gramsPerServing": 250,
    "calories": 175,
    "protein": 3.5,
    "carbs": 26.0,
    "fat": 6.0,
    "fiber": 0.0
  },
  {
    "id": "bac-xiu",
    "nameVi": "Bạc xỉu",
    "nameEn": "Vietnamese White Coffee",
    "aliases": [
      "bac xiu",
      "white coffee"
    ],
    "category": "drinks",
    "servingLabelVi": "1 ly (280ml)",
    "servingLabelEn": "1 cup (280ml)",
    "gramsPerServing": 280,
    "calories": 225,
    "protein": 4.5,
    "carbs": 32.0,
    "fat": 8.5,
    "fiber": 0.0
  },
  {
    "id": "tra-sua-tran-chau",
    "nameVi": "Trà sữa trân châu đường đen",
    "nameEn": "Brown Sugar Boba Milk Tea",
    "aliases": [
      "tra sua",
      "tra sua tran chau",
      "milk tea",
      "boba"
    ],
    "category": "drinks",
    "servingLabelVi": "1 ly M (450ml)",
    "servingLabelEn": "1 cup M (450ml)",
    "gramsPerServing": 450,
    "calories": 420,
    "protein": 4.0,
    "carbs": 74.0,
    "fat": 12.0,
    "fiber": 0.5
  },
  {
    "id": "tra-dao-cam-sa",
    "nameVi": "Trà đào cam sả",
    "nameEn": "Peach Orange Lemongrass Tea",
    "aliases": [
      "tra dao",
      "tra dao cam sa",
      "peach tea"
    ],
    "category": "drinks",
    "servingLabelVi": "1 ly (400ml)",
    "servingLabelEn": "1 cup (400ml)",
    "gramsPerServing": 400,
    "calories": 145,
    "protein": 0.6,
    "carbs": 35.0,
    "fat": 0.2,
    "fiber": 0.8
  },
  {
    "id": "nuoc-cam-ep",
    "nameVi": "Nước cam ép nguyên chất",
    "nameEn": "Fresh Orange Juice",
    "aliases": [
      "nuoc cam",
      "nuoc cam ep",
      "orange juice"
    ],
    "category": "drinks",
    "servingLabelVi": "1 ly (250ml)",
    "servingLabelEn": "1 glass (250ml)",
    "gramsPerServing": 250,
    "calories": 112,
    "protein": 1.8,
    "carbs": 26.0,
    "fat": 0.5,
    "fiber": 0.5
  },
  {
    "id": "nuoc-dua-tuoi",
    "nameVi": "Nước dừa tươi",
    "nameEn": "Fresh Coconut Water",
    "aliases": [
      "nuoc dua",
      "dua tuoi",
      "coconut water"
    ],
    "category": "drinks",
    "servingLabelVi": "1 quả (330ml)",
    "servingLabelEn": "1 coconut (330ml)",
    "gramsPerServing": 330,
    "calories": 65,
    "protein": 1.0,
    "carbs": 14.5,
    "fat": 0.3,
    "fiber": 1.5
  },
  {
    "id": "sinh-to-bo",
    "nameVi": "Sinh tố bơ sữa",
    "nameEn": "Avocado Smoothie",
    "aliases": [
      "sinh to bo",
      "avocado smoothie"
    ],
    "category": "drinks",
    "servingLabelVi": "1 ly (350ml)",
    "servingLabelEn": "1 glass (350ml)",
    "gramsPerServing": 350,
    "calories": 340,
    "protein": 5.5,
    "carbs": 34.0,
    "fat": 21.0,
    "fiber": 5.5
  },
  {
    "id": "matcha-latte",
    "nameVi": "Matcha Latte đá",
    "nameEn": "Iced Matcha Latte",
    "aliases": [
      "matcha latte",
      "matcha",
      "tra xanh sua"
    ],
    "category": "drinks",
    "servingLabelVi": "1 ly (350ml)",
    "servingLabelEn": "1 cup (350ml)",
    "gramsPerServing": 350,
    "calories": 195,
    "protein": 6.5,
    "carbs": 27.0,
    "fat": 6.5,
    "fiber": 1.0
  },
  {
    "id": "ga-ran-gion",
    "nameVi": "Đùi gà rán giòn",
    "nameEn": "Crispy Fried Chicken",
    "aliases": [
      "ga ran",
      "dui ga ran",
      "kfc",
      "fried chicken"
    ],
    "category": "snacks",
    "servingLabelVi": "1 miếng (140g)",
    "servingLabelEn": "1 piece (140g)",
    "gramsPerServing": 140,
    "calories": 360,
    "protein": 22.0,
    "carbs": 16.0,
    "fat": 23.0,
    "fiber": 0.5
  },
  {
    "id": "hamburger-bo",
    "nameVi": "Hamburger bò phô mai",
    "nameEn": "Beef Cheeseburger",
    "aliases": [
      "hamburger",
      "burger",
      "cheeseburger",
      "burger bo"
    ],
    "category": "snacks",
    "servingLabelVi": "1 cái (210g)",
    "servingLabelEn": "1 burger (210g)",
    "gramsPerServing": 210,
    "calories": 520,
    "protein": 26.0,
    "carbs": 44.0,
    "fat": 26.0,
    "fiber": 2.2
  },
  {
    "id": "pizza-pepperoni",
    "nameVi": "Pizza phô mai xúc xích",
    "nameEn": "Pepperoni Cheese Pizza",
    "aliases": [
      "pizza",
      "pizza pho mai",
      "pepperoni pizza"
    ],
    "category": "snacks",
    "servingLabelVi": "1 miếng (125g)",
    "servingLabelEn": "1 slice (125g)",
    "gramsPerServing": 125,
    "calories": 310,
    "protein": 13.5,
    "carbs": 35.0,
    "fat": 13.0,
    "fiber": 1.8
  },
  {
    "id": "khoai-tay-chien",
    "nameVi": "Khoai tây chiên",
    "nameEn": "French Fries",
    "aliases": [
      "khoai tay chien",
      "french fries",
      "fries"
    ],
    "category": "snacks",
    "servingLabelVi": "1 phần vừa (120g)",
    "servingLabelEn": "1 medium (120g)",
    "gramsPerServing": 120,
    "calories": 365,
    "protein": 4.2,
    "carbs": 48.0,
    "fat": 17.5,
    "fiber": 4.0
  },
  {
    "id": "protein-bar",
    "nameVi": "Thanh Protein Bar",
    "nameEn": "Protein Bar",
    "aliases": [
      "protein bar",
      "thanh protein",
      "thanh nang luong"
    ],
    "category": "snacks",
    "servingLabelVi": "1 thanh (60g)",
    "servingLabelEn": "1 bar (60g)",
    "gramsPerServing": 60,
    "calories": 215,
    "protein": 20.0,
    "carbs": 21.0,
    "fat": 6.5,
    "fiber": 4.5
  },
  {
    "id": "banh-bao-nhan-thit",
    "nameVi": "Bánh bao nhân thịt trứng",
    "nameEn": "Steamed Pork & Egg Bun",
    "aliases": [
      "banh bao",
      "banh bao thit",
      "steamed bun"
    ],
    "category": "snacks",
    "servingLabelVi": "1 cái (150g)",
    "servingLabelEn": "1 bun (150g)",
    "gramsPerServing": 150,
    "calories": 340,
    "protein": 13.0,
    "carbs": 47.0,
    "fat": 11.0,
    "fiber": 1.8
  },
  {
    "id": "banh-gio",
    "nameVi": "Bánh giò",
    "nameEn": "Vietnamese Pyramid Rice Dumpling",
    "aliases": [
      "banh gio",
      "rice dumpling"
    ],
    "category": "snacks",
    "servingLabelVi": "1 cái (200g)",
    "servingLabelEn": "1 piece (200g)",
    "gramsPerServing": 200,
    "calories": 330,
    "protein": 11.5,
    "carbs": 39.0,
    "fat": 14.0,
    "fiber": 1.5
  },
  {
    "id": "banh-trang-tron",
    "nameVi": "Bánh tráng trộn",
    "nameEn": "Mixed Rice Paper Salad",
    "aliases": [
      "banh trang tron",
      "banh trang",
      "rice paper salad"
    ],
    "category": "snacks",
    "servingLabelVi": "1 bịch (180g)",
    "servingLabelEn": "1 serving (180g)",
    "gramsPerServing": 180,
    "calories": 390,
    "protein": 11.0,
    "carbs": 54.0,
    "fat": 14.5,
    "fiber": 2.0
  },
  {
    "id": "sua-chua-hop",
    "nameVi": "Sữa chua ăn có đường",
    "nameEn": "Sweetened Yogurt Cup",
    "aliases": [
      "sua chua",
      "sua chua hop",
      "yogurt cup"
    ],
    "category": "snacks",
    "servingLabelVi": "1 hộp (100g)",
    "servingLabelEn": "1 cup (100g)",
    "gramsPerServing": 100,
    "calories": 102,
    "protein": 3.5,
    "carbs": 15.0,
    "fat": 3.0,
    "fiber": 0.0
  },
  {
    "id": "so-co-la-den",
    "nameVi": "Sô cô la đen (70% cacao)",
    "nameEn": "Dark Chocolate 70%",
    "aliases": [
      "so co la den",
      "socola den",
      "dark chocolate",
      "chocolate"
    ],
    "category": "snacks",
    "servingLabelVi": "30g",
    "servingLabelEn": "30g",
    "gramsPerServing": 30,
    "calories": 175,
    "protein": 2.4,
    "carbs": 13.5,
    "fat": 12.5,
    "fiber": 3.2
  },
  {
    "id": "banh-flan-caramen",
    "nameVi": "Bánh flan (Caramen)",
    "nameEn": "Creme Caramel Flan",
    "aliases": [
      "banh flan",
      "caramen",
      "flan"
    ],
    "category": "snacks",
    "servingLabelVi": "1 hộp (100g)",
    "servingLabelEn": "1 cup (100g)",
    "gramsPerServing": 100,
    "calories": 155,
    "protein": 4.8,
    "carbs": 21.0,
    "fat": 5.5,
    "fiber": 0.0
  },
  {
    "id": "banh-chung",
    "nameVi": "Bánh chưng",
    "nameEn": "Sticky Rice Square Cake",
    "aliases": [
      "banh chung",
      "banh tet"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 góc (180g)",
    "servingLabelEn": "1 slice (180g)",
    "gramsPerServing": 180,
    "calories": 385,
    "protein": 11.5,
    "carbs": 59.0,
    "fat": 11.5,
    "fiber": 2.5
  },
  {
    "id": "mi-xao-bo",
    "nameVi": "Mì xào bò",
    "nameEn": "Stir-Fried Noodles with Beef",
    "aliases": [
      "mi xao bo",
      "mi xao",
      "beef stir fried noodles"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 đĩa (380g)",
    "servingLabelEn": "1 plate (380g)",
    "gramsPerServing": 380,
    "calories": 545,
    "protein": 24.0,
    "carbs": 63.0,
    "fat": 21.5,
    "fiber": 3.2
  },
  {
    "id": "banh-canh-cua",
    "nameVi": "Bánh canh cua",
    "nameEn": "Thick Crab Noodle Soup",
    "aliases": [
      "banh canh",
      "banh canh cua",
      "crab udon soup"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (480g)",
    "servingLabelEn": "1 bowl (480g)",
    "gramsPerServing": 480,
    "calories": 465,
    "protein": 23.0,
    "carbs": 64.0,
    "fat": 12.5,
    "fiber": 1.8
  },
  {
    "id": "bun-ca-ha-noi",
    "nameVi": "Bún cá",
    "nameEn": "Crispy Fish Rice Noodle Soup",
    "aliases": [
      "bun ca",
      "fish noodle soup"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (460g)",
    "servingLabelEn": "1 bowl (460g)",
    "gramsPerServing": 460,
    "calories": 430,
    "protein": 25.0,
    "carbs": 56.0,
    "fat": 11.5,
    "fiber": 2.5
  },
  {
    "id": "com-ca-kho-to",
    "nameVi": "Cơm cá kho tộ",
    "nameEn": "Caramelized Claypot Fish & Rice",
    "aliases": [
      "ca kho to",
      "com ca kho",
      "claypot fish"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 phần (380g)",
    "servingLabelEn": "1 serving (380g)",
    "gramsPerServing": 380,
    "calories": 495,
    "protein": 27.0,
    "carbs": 58.0,
    "fat": 16.5,
    "fiber": 1.2
  },
  {
    "id": "chao-long",
    "nameVi": "Cháo lòng",
    "nameEn": "Pork Offal Rice Porridge",
    "aliases": [
      "chao long",
      "pork porridge"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (420g)",
    "servingLabelEn": "1 bowl (420g)",
    "gramsPerServing": 420,
    "calories": 395,
    "protein": 22.0,
    "carbs": 42.0,
    "fat": 15.0,
    "fiber": 0.8
  },
  {
    "id": "thit-bo-xao-bong-cai",
    "nameVi": "Thịt bò xào bông cải xanh",
    "nameEn": "Beef & Broccoli Stir-Fry",
    "aliases": [
      "bo xao bong cai",
      "beef broccoli",
      "thit bo xao"
    ],
    "category": "protein",
    "servingLabelVi": "200g",
    "servingLabelEn": "200g",
    "gramsPerServing": 200,
    "calories": 275,
    "protein": 26.0,
    "carbs": 10.0,
    "fat": 14.5,
    "fiber": 3.0
  },
  {
    "id": "edamame-dau-nanh",
    "nameVi": "Đậu nành Nhật luộc (Edamame)",
    "nameEn": "Steamed Edamame",
    "aliases": [
      "edamame",
      "dau nanh nhat"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 121,
    "protein": 11.9,
    "carbs": 8.9,
    "fat": 5.2,
    "fiber": 5.2
  },
  {
    "id": "ca-thu-nuong",
    "nameVi": "Cá thu nướng / áp chảo",
    "nameEn": "Grilled Mackerel",
    "aliases": [
      "ca thu",
      "mackerel"
    ],
    "category": "protein",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 205,
    "protein": 19.0,
    "carbs": 0.0,
    "fat": 13.9,
    "fiber": 0.0
  },
  {
    "id": "sua-protein-hop",
    "nameVi": "Sữa uống giàu đạm (RTD 330ml)",
    "nameEn": "Ready-to-Drink Protein Milk",
    "aliases": [
      "sua protein",
      "protein milk",
      "whey hop"
    ],
    "category": "drinks",
    "servingLabelVi": "1 hộp (330ml)",
    "servingLabelEn": "1 carton (330ml)",
    "gramsPerServing": 330,
    "calories": 180,
    "protein": 25.0,
    "carbs": 11.0,
    "fat": 3.5,
    "fiber": 0.0
  },
  {
    "id": "tra-xanh-khong-duong",
    "nameVi": "Trà xanh / Ô long không đường",
    "nameEn": "Unsweetened Green / Oolong Tea",
    "aliases": [
      "tra xanh",
      "tra o long",
      "green tea",
      "oolong tea"
    ],
    "category": "drinks",
    "servingLabelVi": "1 chai (350ml)",
    "servingLabelEn": "1 bottle (350ml)",
    "gramsPerServing": 350,
    "calories": 0,
    "protein": 0.0,
    "carbs": 0.0,
    "fat": 0.0,
    "fiber": 0.0
  },
  {
    "id": "nuoc-ep-tao",
    "nameVi": "Nước ép táo",
    "nameEn": "Apple Juice",
    "aliases": [
      "nuoc ep tao",
      "apple juice"
    ],
    "category": "drinks",
    "servingLabelVi": "1 ly (250ml)",
    "servingLabelEn": "1 glass (250ml)",
    "gramsPerServing": 250,
    "calories": 114,
    "protein": 0.2,
    "carbs": 28.0,
    "fat": 0.3,
    "fiber": 0.5
  },
  {
    "id": "mi-udon-bo",
    "nameVi": "Mì Udon bò",
    "nameEn": "Beef Udon Noodle Soup",
    "aliases": [
      "mi udon",
      "udon bo",
      "beef udon"
    ],
    "category": "carbs",
    "servingLabelVi": "1 tô (450g)",
    "servingLabelEn": "1 bowl (450g)",
    "gramsPerServing": 450,
    "calories": 440,
    "protein": 22.0,
    "carbs": 64.0,
    "fat": 9.5,
    "fiber": 2.0
  },
  {
    "id": "mi-spaghetti-sot-bo-bam",
    "nameVi": "Mì Ý sốt bò băm (Bolognese)",
    "nameEn": "Spaghetti Bolognese",
    "aliases": [
      "spaghetti bolognese",
      "mi y sot bo bam",
      "mi y bo bam"
    ],
    "category": "carbs",
    "servingLabelVi": "1 đĩa (350g)",
    "servingLabelEn": "1 plate (350g)",
    "gramsPerServing": 350,
    "calories": 490,
    "protein": 24.0,
    "carbs": 58.0,
    "fat": 17.5,
    "fiber": 3.5
  },
  {
    "id": "nho-tuoi",
    "nameVi": "Nho tươi",
    "nameEn": "Fresh Grapes",
    "aliases": [
      "nho",
      "nho tuoi",
      "grapes"
    ],
    "category": "fruits",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 104,
    "protein": 1.1,
    "carbs": 27.0,
    "fat": 0.2,
    "fiber": 1.4
  },
  {
    "id": "le-tuoi",
    "nameVi": "Quả lê",
    "nameEn": "Fresh Pear",
    "aliases": [
      "qua le",
      "le",
      "pear"
    ],
    "category": "fruits",
    "servingLabelVi": "1 quả (170g)",
    "servingLabelEn": "1 medium (170g)",
    "gramsPerServing": 170,
    "calories": 97,
    "protein": 0.6,
    "carbs": 26.0,
    "fat": 0.2,
    "fiber": 5.3
  },
  {
    "id": "du-du-chin",
    "nameVi": "Đu đủ chín",
    "nameEn": "Ripe Papaya",
    "aliases": [
      "du du",
      "papaya"
    ],
    "category": "fruits",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 64,
    "protein": 0.7,
    "carbs": 16.0,
    "fat": 0.4,
    "fiber": 2.5
  },
  {
    "id": "kiwi",
    "nameVi": "Quả Kiwi",
    "nameEn": "Kiwi",
    "aliases": [
      "kiwi",
      "qua kiwi"
    ],
    "category": "fruits",
    "servingLabelVi": "2 quả (140g)",
    "servingLabelEn": "2 medium (140g)",
    "gramsPerServing": 140,
    "calories": 85,
    "protein": 1.6,
    "carbs": 20.5,
    "fat": 0.7,
    "fiber": 4.2
  },
  {
    "id": "trai-thom-dua",
    "nameVi": "Dứa tươi (Thơm)",
    "nameEn": "Fresh Pineapple",
    "aliases": [
      "dua tuoi",
      "thom",
      "pineapple"
    ],
    "category": "fruits",
    "servingLabelVi": "150g",
    "servingLabelEn": "150g",
    "gramsPerServing": 150,
    "calories": 75,
    "protein": 0.8,
    "carbs": 19.5,
    "fat": 0.2,
    "fiber": 2.1
  },
  {
    "id": "ca-rot-luoc",
    "nameVi": "Cà rốt luộc",
    "nameEn": "Boiled Carrots",
    "aliases": [
      "ca rot",
      "carrots",
      "carrot"
    ],
    "category": "vegetables",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 35,
    "protein": 0.8,
    "carbs": 8.2,
    "fat": 0.2,
    "fiber": 3.0
  },
  {
    "id": "mang-tay-ap-chao",
    "nameVi": "Măng tây áp chảo",
    "nameEn": "Pan-Seared Asparagus",
    "aliases": [
      "mang tay",
      "asparagus"
    ],
    "category": "vegetables",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 28,
    "protein": 2.4,
    "carbs": 4.1,
    "fat": 0.6,
    "fiber": 2.1
  },
  {
    "id": "hat-mac-ca",
    "nameVi": "Hạt mắc ca",
    "nameEn": "Macadamia Nuts",
    "aliases": [
      "mac ca",
      "hat mac ca",
      "macadamia"
    ],
    "category": "fats",
    "servingLabelVi": "30g",
    "servingLabelEn": "30g",
    "gramsPerServing": 30,
    "calories": 215,
    "protein": 2.4,
    "carbs": 4.1,
    "fat": 22.7,
    "fiber": 2.6
  },
  {
    "id": "bo-lat",
    "nameVi": "Bơ lạt (Unsalted Butter)",
    "nameEn": "Unsalted Butter",
    "aliases": [
      "bo lat",
      "butter"
    ],
    "category": "fats",
    "servingLabelVi": "10g",
    "servingLabelEn": "10g",
    "gramsPerServing": 10,
    "calories": 72,
    "protein": 0.1,
    "carbs": 0.0,
    "fat": 8.1,
    "fiber": 0.0
  },
  {
    "id": "banh-gao-lut",
    "nameVi": "Bánh gạo lứt ăn kiêng",
    "nameEn": "Brown Rice Cakes",
    "aliases": [
      "banh gao lut",
      "rice cake",
      "rice cakes"
    ],
    "category": "snacks",
    "servingLabelVi": "2 cái (18g)",
    "servingLabelEn": "2 cakes (18g)",
    "gramsPerServing": 18,
    "calories": 70,
    "protein": 1.4,
    "carbs": 15.0,
    "fat": 0.6,
    "fiber": 0.8
  },
  {
    "id": "xuc-xich-nuong",
    "nameVi": "Xúc xích nướng",
    "nameEn": "Grilled Sausage",
    "aliases": [
      "xuc xich",
      "sausage",
      "hot dog"
    ],
    "category": "snacks",
    "servingLabelVi": "1 cây (60g)",
    "servingLabelEn": "1 piece (60g)",
    "gramsPerServing": 60,
    "calories": 185,
    "protein": 8.5,
    "carbs": 2.5,
    "fat": 15.5,
    "fiber": 0.0
  },
  {
    "id": "banh-croissant",
    "nameVi": "Bánh sừng bò (Croissant)",
    "nameEn": "Butter Croissant",
    "aliases": [
      "croissant",
      "banh sung bo"
    ],
    "category": "snacks",
    "servingLabelVi": "1 cái (65g)",
    "servingLabelEn": "1 piece (65g)",
    "gramsPerServing": 65,
    "calories": 265,
    "protein": 5.5,
    "carbs": 30.0,
    "fat": 13.5,
    "fiber": 1.5
  },
  {
    "id": "che-dau-xanh",
    "nameVi": "Chè đậu xanh / đậu đen",
    "nameEn": "Sweet Mung Bean Dessert",
    "aliases": [
      "che dau xanh",
      "che dau den",
      "che"
    ],
    "category": "snacks",
    "servingLabelVi": "1 ly (250g)",
    "servingLabelEn": "1 cup (250g)",
    "gramsPerServing": 250,
    "calories": 270,
    "protein": 6.5,
    "carbs": 55.0,
    "fat": 2.5,
    "fiber": 4.0
  },
  {
    "id": "poke-bowl-ca-hoi",
    "nameVi": "Poke Bowl cá hồi",
    "nameEn": "Salmon Poke Bowl",
    "aliases": [
      "poke bowl",
      "poke ca hoi",
      "salmon bowl"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (380g)",
    "servingLabelEn": "1 bowl (380g)",
    "gramsPerServing": 380,
    "calories": 520,
    "protein": 30.0,
    "carbs": 56.0,
    "fat": 18.5,
    "fiber": 5.0
  },
  {
    "id": "sushi-ca-hoi",
    "nameVi": "Sushi cá hồi (Nigiri / Maki)",
    "nameEn": "Salmon Sushi Roll",
    "aliases": [
      "sushi",
      "sushi ca hoi",
      "salmon sushi"
    ],
    "category": "protein",
    "servingLabelVi": "6 miếng (180g)",
    "servingLabelEn": "6 pieces (180g)",
    "gramsPerServing": 180,
    "calories": 275,
    "protein": 15.0,
    "carbs": 38.0,
    "fat": 6.5,
    "fiber": 1.2
  },
  {
    "id": "cha-ca-la-vong",
    "nameVi": "Chả cá Lã Vọng",
    "nameEn": "Hanoi Turmeric Dill Fish",
    "aliases": [
      "cha ca",
      "cha ca la vong"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 suất (320g)",
    "servingLabelEn": "1 serving (320g)",
    "gramsPerServing": 320,
    "calories": 445,
    "protein": 28.0,
    "carbs": 34.0,
    "fat": 21.0,
    "fiber": 2.5
  },
  {
    "id": "cao-lau-hoi-an",
    "nameVi": "Cao lầu Hội An",
    "nameEn": "Hoi An Cao Lau Noodles",
    "aliases": [
      "cao lau",
      "cao lau hoi an"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 tô (400g)",
    "servingLabelEn": "1 bowl (400g)",
    "gramsPerServing": 400,
    "calories": 470,
    "protein": 22.0,
    "carbs": 61.0,
    "fat": 14.5,
    "fiber": 3.0
  },
  {
    "id": "thit-bo-ham-rau-cu",
    "nameVi": "Bò kho (ăn kèm bánh mì)",
    "nameEn": "Vietnamese Beef Stew & Bread",
    "aliases": [
      "bo kho",
      "beef stew"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 phần (400g)",
    "servingLabelEn": "1 serving (400g)",
    "gramsPerServing": 400,
    "calories": 530,
    "protein": 29.0,
    "carbs": 52.0,
    "fat": 22.0,
    "fiber": 3.5
  },
  {
    "id": "dau-bap-luoc",
    "nameVi": "Đậu bắp luộc",
    "nameEn": "Boiled Okra",
    "aliases": [
      "dau bap",
      "okra"
    ],
    "category": "vegetables",
    "servingLabelVi": "100g",
    "servingLabelEn": "100g",
    "gramsPerServing": 100,
    "calories": 28,
    "protein": 1.9,
    "carbs": 5.5,
    "fat": 0.2,
    "fiber": 3.2
  },
  {
    "id": "hat-bi-xanh",
    "nameVi": "Hạt bí xanh tách vỏ",
    "nameEn": "Pumpkin Seeds",
    "aliases": [
      "hat bi",
      "hat bi xanh",
      "pumpkin seeds"
    ],
    "category": "fats",
    "servingLabelVi": "30g",
    "servingLabelEn": "30g",
    "gramsPerServing": 30,
    "calories": 168,
    "protein": 9.0,
    "carbs": 3.2,
    "fat": 14.7,
    "fiber": 1.8
  },
  {
    "id": "banh-mi-chao",
    "nameVi": "Bánh mì chảo thập cẩm",
    "nameEn": "Pan-Sizzled Banh Mi Platter",
    "aliases": [
      "banh mi chao",
      "banh my chao"
    ],
    "category": "vietnamese",
    "servingLabelVi": "1 chảo (340g)",
    "servingLabelEn": "1 skillet (340g)",
    "gramsPerServing": 340,
    "calories": 610,
    "protein": 26.0,
    "carbs": 54.0,
    "fat": 31.0,
    "fiber": 2.5
  }
];
