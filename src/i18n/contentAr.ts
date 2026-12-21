/**
 * Arabic copy for seeded catalogue records (products, birds, categories,
 * bundles, zones, reviews, standards, showroom pills).
 *
 * Keyed by the English text the record already carries. Nothing in `src/data`
 * or in the CMS/Supabase path changes: `pickText()` looks a record up here when
 * Arabic is active and falls back to English when a string has no translation,
 * so a boutique edit can never display a fabricated Arabic sentence.
 */
export const contentAr: Record<string, string> = {
  /* ---------- shared labels ---------- */
  Small: 'صغير',
  Medium: 'متوسط',
  Large: 'كبير',
  'Rare Parrots': 'الببغاوات النادرة',
  'Cages & Habitats': 'الأقفاص والبيوت',
  'Food & Nutrition': 'الغذاء والتغذية',
  'Toys & Enrichment': 'الألعاب والإثراء',
  'Care & Grooming': 'العناية والتنظيف',
  'Aquarium Fish': 'أسماك الزينة',
  Tortoises: 'السلاحف',
  'Pet Accessories': 'إكسسوارات الحيوانات',
  Macaw: 'مكاو',
  'African Grey': 'الرمادي الأفريقي',
  Cockatoo: 'كوكاتو',
  Conure: 'كونيور',
  Eclectus: 'إكلكتوس',
  Amazon: 'أمازون',
  Senegal: 'سنغال',
  Cockatiel: 'كوكاتيل',
  Moderate: 'معتدل',
  High: 'عالٍ',
  Exceptional: 'استثنائي',
  Gentle: 'لطيف',
  Playful: 'مرح',
  Social: 'اجتماعي',
  Affectionate: 'كثير التعلّق',
  Independent: 'مستقل',
  Dimensions: 'المقاسات',
  Materials: 'المواد',
  Care: 'العناية',
  Origin: 'المصدر',
  Weight: 'الوزن',
  Ingredients: 'المكوّنات',
  'Shelf life': 'مدة الصلاحية',
  Volume: 'الحجم',
  Dosage: 'الجرعة',
  Protein: 'البروتين',
  Sunflower: 'عبّاد الشمس',
  Contents: 'المحتويات',

  /* ---------- categories ---------- */
  'Companions with complete health files': 'رفقاء بملفات صحية كاملة',
  'Macaws, African Greys and cockatoos from licensed breeders — every bird carries a documented behaviour and health file, with availability confirmed in the showroom.':
    'مكاو ورمادي أفريقي وكوكاتو من مربّين مرخّصين — لكل طائر ملف سلوكي وصحي موثّق، ويُؤكَّد التوفر في المعرض.',
  '8 birds': '8 طيور',
  'Cages & Architectural Habitats': 'الأقفاص والبيوت المعمارية',
  'Architecture built around the bird': 'عمارة تُبنى حول الطائر',
  'Solid oak, brushed brass and bird-safe finishes — pieces that last and suit the Saudi salon.':
    'بلوط صلب ونحاس مصقول ولمسات آمنة للطيور — قطع تدوم وتليق بالصالون السعودي.',
  '4 habitats': '4 بيوت',
  'Gourmet Food & Nutrition': 'الغذاء والتغذية الفاخرة',
  'A table set to veterinary standards': 'مائدة بمعايير بيطرية',
  'Cold-pressed pellets, organic nut blends and supplements with clear batch dates.':
    'حبيبات معصورة على البارد وخلطات مكسرات عضوية ومكمّلات بتواريخ دفعات واضحة.',
  '5 formulas': '5 تركيبات',
  'Daily mental work': 'عمل ذهني يومي',
  'Olive wood, acacia and palm rope — natural enrichment that prevents boredom and protects plumage.':
    'خشب زيتون وأكاسيا وحبل نخيل — إثراء طبيعي يمنع الملل ويحمي الريش.',
  '4 pieces': '4 قطع',

  /* ---------- habitats ---------- */
  'Majlis Flight Tower — Oak & Brass Aviary': 'برج الطيران للمجلس — بيت من البلوط والنحاس',
  'A matte brass frame on a solid oak base at 185 cm — vertical flight space that belongs in a majlis.':
    'هيكل نحاسي مطفي على قاعدة بلوط صلب بارتفاع 185 سم — مساحة طيران رأسية تليق بالمجلس.',
  'This tower is designed to read as furniture before it reads as a cage. The base is humidity-sealed solid oak, the frame is matte brass with a bird-safe finish, and the upper ventilation bays keep air moving through an Al Ahsa summer.':
    'صُمّم هذا البرج ليُقرأ كقطعة أثاث قبل أن يُقرأ كقفص. القاعدة بلوط صلب معالج ضد الرطوبة، والهيكل نحاس مطفي بلمسة آمنة للطيور، وفتحات التهوية العلوية تُبقي الهواء متحركًا في صيف الأحساء.',
  'Solid oak · matte brass · 3 mm stainless mesh': 'بلوط صلب · نحاس مطفي · شبك ستيل 3 مم',
  'Damp cloth and wood-safe oil monthly': 'قطعة قماش رطبة وزيت آمن للخشب شهريًا',
  'Made in the Al Ahsa workshop': 'صُنع في ورشة الأحساء',
  Exclusive: 'حصري',
  'Al Ahsa Domed Salon Cage — Oasis Green': 'قفص صالون الأحساء المقبّب — أخضر الواحة',
  'A brass finial and wide doors in matte oasis green, 140 cm tall — made for salon corners.':
    'قمة نحاسية وأبواب واسعة بلون أخضر الواحة المطفي، بارتفاع 140 سم — مصمّم لزوايا الصالون.',
  'A mid-size habitat with a domed top opening for easy daily dish changes and adjustable wooden perches. The powder coating is bird-safe and lick-resistance tested.':
    'بيت متوسط الحجم بقمة مقبّبة تُفتح لتغيير الأطباق يوميًا ومجاثم خشبية قابلة للتعديل. الطلاء الآمن للطيور مُختبر ضد اللعق.',
  'Powder-coated steel · brass finial · ceramic dishes': 'ستيل مطلي · قمة نحاس · أطباق سيراميك',
  'Weekly wipe-down and hinge greasing every 6 months': 'مسح أسبوعي وتشحيم المفصلات كل 6 أشهر',
  'Free home assembly across Al Ahsa': 'تركيب منزلي مجاني داخل الأحساء',
  'Free assembly': 'تركيب مجاني',
  'Riyadh Atrium Tower — Wide Flight Habitat': 'برج بهو الرياض — بيت طيران واسع',
  'Wide horizontal space with a removable lower tray and tile-safe anchoring.':
    'مساحة أفقية واسعة بدرج سفلي قابل للإزالة وتثبيت آمن على البلاط.',
  'Built for villas and open living rooms: flat castors that will not mark marble, and horizontal bars that encourage climbing instead of cramped vertical flight.':
    'مصمّم للفلل وغرف المعيشة المفتوحة: عجلات مسطحة لا تترك أثرًا على الرخام، وقضبان أفقية تشجّع التسلق بدل الطيران الرأسي المحدود.',
  'Coated aluminium · beech · bird-safe ABS': 'ألومنيوم مطلي · خشب الزان · ABS آمن للطيور',
  'Weekly cleaning of the lower tray': 'تنظيف الدرج السفلي أسبوعيًا',
  'Imported and assembled in KSA': 'مستورد ومُجمّع في المملكة',
  'Heritage Sandstone Table Cage': 'قفص طاولة الحجر التراثي',
  'A 90 cm tabletop piece with a stone finish drawn from Al Ahsa’s mud-brick houses.':
    'قطعة 90 سم على الطاولة بلمسة حجرية مستوحاة من بيوت الأحساء الطينية.',
  'Suited to small birds and reception spaces, with a weighted base that stops wobble and a wide front door.':
    'يناسب الطيور الصغيرة ومساحات الاستقبال، بقاعدة ثقيلة تمنع الاهتزاز وباب أمامي واسع.',
  'Bird-safe stone composite · coated mesh': 'مركّب حجري آمن للطيور · شبك مطلي',
  'Damp cloth only — no harsh cleaners': 'قطعة قماش رطبة فقط — دون منظفات قوية',
  'Made in Al Ahsa': 'صُنع في الأحساء',

  /* ---------- nutrition ---------- */
  'Cold-Pressed Pellets — African Grey Formula 1 kg': 'حبيبات معصورة على البارد — تركيبة الرمادي الأفريقي 1 كجم',
  'No artificial colours, rich in calcium and vitamin A for plumage and beak health.':
    'بلا ألوان صناعية، غنية بالكالسيوم وفيتامين أ لصحة الريش والمنقار.',
  'Low-heat pressed to preserve enzymes and sealed with a clear batch date. Daily serving is 30–45 g for a medium bird.':
    'تُعصر بحرارة منخفضة للحفاظ على الإنزيمات وتُغلّق بتاريخ دفعة واضح. الحصة اليومية 30–45 جم لطائر متوسط.',
  'Corn · whole wheat · soy · calcium': 'ذرة · قمح كامل · صويا · كالسيوم',
  '12 months from batch date': '12 شهرًا من تاريخ الدفعة',
  'Blended in KSA': 'خُلطت في المملكة',
  Bestseller: 'الأكثر طلبًا',
  'Oasis Nut & Fruit Blend 2 kg': 'خلطة الواحة من المكسرات والفواكه 2 كجم',
  'Almonds, Brazil nuts and unsweetened papaya — a healthy reward that will not cause obesity.':
    'لوز وجوز برازيلي وبابايا غير محلاة — مكافأة صحية لا تسبب السمنة.',
  'The nut ratio is controlled so this stays a supplement, not a staple: 20 g a day maximum for a medium bird. Store cool and dry.':
    'نسبة المكسرات مضبوطة لتبقى مكمّلًا لا غذاءً أساسيًا: 20 جم يوميًا كحد أقصى لطائر متوسط. تُحفظ في مكان بارد وجاف.',
  'Almond · Brazil nut · papaya · raisin': 'لوز · جوز برازيلي · بابايا · زبيب',
  '9 months': '9 أشهر',
  'Imported nuts, packed locally': 'مكسرات مستوردة، تُعبّأ محليًا',
  'Golden Feathers Omega-3 Supplement 250 ml': 'مكمّل أوميغا-3 الريش الذهبي 250 مل',
  'Flax and chia oil drops to strengthen plumage after moulting season.':
    'قطرات زيت الكتان والشيا لتقوية الريش بعد موسم القلش.',
  'Add three drops to daily food. Recommended for six weeks, then a month’s pause to avoid over-supplementation.':
    'أضف ثلاث قطرات إلى الطعام اليومي. يُنصح به ستة أسابيع ثم شهر توقف لتجنّب الإفراط في المكمّلات.',
  '250 ml': '250 مل',
  '3 drops daily': '3 قطرات يوميًا',
  'Refrigerate after opening': 'يُحفظ في الثلاجة بعد الفتح',
  'Veterinary-lab certified': 'معتمد من مختبر بيطري',
  'Hand-Rearing Weaning Formula 800 g': 'تركيبة الفطام والتربية اليدوية 800 جم',
  'A smooth, easily dissolved 22% protein formula — used under veterinary supervision only.':
    'تركيبة ناعمة سهلة الذوبان ببروتين 22% — تُستخدم تحت إشراف بيطري فقط.',
  'Intended for licensed breeders and critical weaning windows. Mix with 40 °C water and use within the hour.':
    'مخصّصة للمربّين المرخّصين وفترات الفطام الحرجة. تُخلط بماء 40 °م وتُستخدم خلال ساعة.',
  '800 g': '800 جم',
  '1 kg': '1 كجم',
  '2 kg': '2 كجم',
  '22%': '22%',
  'Freeze after opening': 'تُجمّد بعد الفتح',
  'Vet-licensed production': 'إنتاج مرخّص بيطريًا',
  'Daily Vitality Seed Mix — Low Sunflower 1.5 kg': 'خلطة بذور الحيوية اليومية — عبّاد شمس منخفض 1.5 كجم',
  'A balanced blend with low sunflower content to protect the liver and reduce aggression.':
    'خلطة متوازنة بنسبة عبّاد شمس منخفضة لحماية الكبد وتقليل العدوانية.',
  'Use for variety, never as the sole diet. Contains millet, flax and hulled oats.':
    'تُستخدم للتنويع، وليست غذاءً وحيدًا. تحتوي الدخن والكتان والشوفان المقشّر.',
  '1.5 kg': '1.5 كجم',
  'Under 8%': 'أقل من 8%',
  '10 months': '10 أشهر',
  'Al Ahsa · packed locally': 'الأحساء · تُعبّأ محليًا',

  /* ---------- enrichment ---------- */
  'Olive Wood Foraging Ladder': 'سلّم البحث عن الطعام من خشب الزيتون',
  'Untreated natural olive wood in three tiers — hides treats and rewards foraging.':
    'خشب زيتون طبيعي غير معالج بثلاث طبقات — يخفي المكافآت ويشجّع البحث.',
  'Hangs from four brass hooks and takes fruit pieces or pellets. Replace rather than sterilise once the wood wears.':
    'يُعلّق بأربعة خطافات نحاسية ويحمل قطع الفاكهة أو الحبيبات. يُستبدل بدل التعقيم عند تآكل الخشب.',
  'Olive wood · hemp rope · brass hooks': 'خشب زيتون · حبل قنب · خطافات نحاس',
  'Warm-water rinse and full drying before use': 'شطف بماء دافئ وتجفيف كامل قبل الاستخدام',
  'Local craft': 'حرفة محلية',
  'Hand-Woven Palm Rope Swing': 'أرجوحة حبل النخيل المنسوجة يدويًا',
  'Hand-woven palm fibre on a wooden frame — climbing and balance work for every size.':
    'ألياف نخيل منسوجة يدويًا على إطار خشبي — تدريب على التسلق والتوازن لكل الأحجام.',
  'Woven in Al Ahsa from sterilised palm fibre and rated to 4 kg. Encourages foot use instead of cage-bar clinging.':
    'تُنسج في الأحساء من ألياف نخيل معقّمة وتتحمل حتى 4 كجم. تشجّع استخدام القدمين بدل التعلّق بقضبان القفص.',
  'Sterilised palm fibre · beech frame': 'ألياف نخيل معقّمة · إطار زان',
  'Dry clean · replace when the weave frays': 'تنظيف جاف · تُستبدل عند تمزّق النسج',
  'Hand-woven in Al Ahsa': 'منسوجة يدويًا في الأحساء',
  Artisan: 'حِرفي',
  'Brass Bell & Leather Tassel Set': 'طقم الجرس النحاسي وشرّابات الجلد',
  'A matte bell with vegetable-tanned leather strips for small and medium birds.':
    'جرس مطفي مع شرائط جلد مدبوغ نباتيًا للطيور الصغيرة والمتوسطة.',
  'Chrome-free vegetable-tanned leather and a smooth-edged bell that cannot catch a beak. Monitor during first use.':
    'جلد مدبوغ نباتيًا خالٍ من الكروم وجرس بحواف ناعمة لا تعلق بالمنقار. يُراقب في أول استخدام.',
  'Matte brass · vegetable-tanned leather': 'نحاس مطفي · جلد مدبوغ نباتيًا',
  'Dry wipe only': 'مسح جاف فقط',
  'Locally assembled': 'مُجمّع محليًا',
  'Acacia Foraging Wheel': 'عجلة البحث من خشب الأكاسيا',
  'A rotating wheel with hiding chambers that keeps a clever bird busy for twenty minutes.':
    'عجلة دوّارة بغرف إخفاء تُشغل الطائر الذكي عشرين دقيقة.',
  'Built for macaws, African Greys and Amazons. Fill with pellets and mount on the cage side with the safety clip.':
    'مصمّمة للمكاو والرمادي الأفريقي والأمازون. تُملأ بالحبيبات وتُثبّت على جانب القفص بمشبك الأمان.',
  'Solid acacia · stainless clip': 'أكاسيا صلب · مشبك ستيل',
  'Replace once cracks appear': 'تُستبدل عند ظهور شقوق',

  /* ---------- care ---------- */
  'Grooming & Beak Care Kit': 'طقم العناية بالريش والمنقار',
  'Stainless tools, a smooth polishing step and a brush — no unnecessary sharp instruments.':
    'أدوات ستيل ومرحلة صقل ناعمة وفرشاة — دون أدوات حادة غير ضرورية.',
  'For light home care between veterinary visits. Never use for deep trimming without professional supervision.':
    'للعناية المنزلية الخفيفة بين زيارات الطبيب. لا تُستخدم للتقليم العميق دون إشراف مختص.',
  '6 stainless pieces · file · brush': '6 قطع ستيل · مبرد · فرشاة',
  'Rust-resistant stainless · silicone grip': 'ستيل مقاوم للصدأ · قبضة سيليكون',
  'Sterilise before each use and dry fully': 'تعقيم قبل كل استخدام وتجفيف كامل',
  'Veterinary approved': 'معتمد بيطريًا',
  'Oasis Mist Bath Station': 'محطة رشّ الاستحمام الواحية',
  'Adjustable fine mist on a non-slip ceramic base — bath time without stress.':
    'رشّ ناعم قابل للتعديل على قاعدة سيراميك مانعة للانزلاق — استحمام بلا توتر.',
  'Mounts to the cage edge or wall with a silent pump and collection basin. Helps plumage condition in Al Ahsa’s dry air.':
    'تُثبّت على حافة القفص أو الحائط بمضخة صامتة وحوض تجميع. تساعد على حالة الريش في هواء الأحساء الجاف.',
  'Ceramic · bird-safe ABS · silent pump': 'سيراميك · ABS آمن للطيور · مضخة صامتة',
  'Clean the basin after every use': 'تنظيف الحوض بعد كل استخدام',
  'Two-year warranty': 'ضمان سنتين',

  /* ---------- birds ---------- */
  'African Grey · Congo': 'الرمادي الأفريقي · الكونغو',
  '2 years': 'سنتان',
  '50–60 years': '50–60 سنة',
  'West and Central Africa': 'غرب ووسط أفريقيا',
  'The most intelligent parrot kept in homes — a quiet companion that needs daily mental work more than noise.':
    'أذكى ببغاء يُربّى في المنازل — رفيق هادئ يحتاج عملًا ذهنيًا يوميًا أكثر من الضجيج.',
  'Highly sensitive to tone of voice. Thrives in a calm home with steady routine and daily conversation, and may mimic its keeper with startling accuracy.':
    'حسّاس جدًا لنبرة الصوت. يزدهر في بيت هادئ بروتين ثابت ومحادثة يومية، وقد يقلّد مربّيه بدقة مدهشة.',
  '65% species pellets, 25% leafy greens and fruit, 10% raw nuts — with attention to calcium and vitamin A.':
    '65% حبيبات مخصّصة، 25% خضروات ورقية وفاكهة، 10% مكسرات نيئة — مع الاهتمام بالكالسيوم وفيتامين أ.',
  'A cage at least 90 cm wide, 10–12 hours of sleep in a quiet room, and daily foraging toys.':
    'قفص بعرض 90 سم على الأقل، ونوم 10–12 ساعة في غرفة هادئة، وألعاب بحث يومية.',
  'Full veterinary exam, blood and feather analysis, and a written report handed over with the bird. Vaccination per veterinary advice.':
    'فحص بيطري كامل وتحليل دم وريش وتقرير مكتوب يُسلَّم مع الطائر. التحصين وفق إرشاد الطبيب البيطري.',
  'Exceptional intelligence': 'ذكاء استثنائي',
  'Speech mimicry': 'محاكاة الكلام',
  'Noise sensitive': 'حسّاس للضجيج',
  'Blue-and-Gold Macaw': 'المكاو الأزرق والذهبي',
  '2 years 2 months': 'سنتان وشهران',
  'South America': 'أمريكا الجنوبية',
  'A regal presence with high intelligence, needing generous flight space and a keeper who reads body language.':
    'حضور ملكي بذكاء عالٍ، يحتاج مساحة طيران سخية ومربّيًا يقرأ لغة الجسد.',
  'Playful and curious, but tests boundaries. Needs daily positive training and at least two hours outside the cage.':
    'مرح وفضولي، لكنه يختبر الحدود. يحتاج تدريبًا إيجابيًا يوميًا وساعتين خارج القفص على الأقل.',
  '60% large pellets, 15% nuts (almond, Brazil), 25% vegetables and fruit.':
    '60% حبيبات كبيرة، 15% مكسرات (لوز، جوز برازيلي)، 25% خضروات وفاكهة.',
  'A flight cage at least 120 cm wide, wooden perches in varied diameters, and safe shredding toys.':
    'قفص طيران بعرض 120 سم على الأقل، ومجاثم خشبية بأقطار متنوعة، وألعاب تمزيق آمنة.',
  'Cardiac and respiratory screening, feather analysis, and licensed-breeder origin documentation.':
    'فحص قلب وتنفّس وتحليل ريش ووثائق مصدر من مربٍّ مرخّص.',
  'High energy': 'طاقة عالية',
  'Loud voice': 'صوت عالٍ',
  'Needs large space': 'يحتاج مساحة كبيرة',
  'Umbrella Cockatoo': 'الكوكاتو المظلّي',
  '2.5 years': 'سنتان ونصف',
  '40–50 years': '40–50 سنة',
  Indonesia: 'إندونيسيا',
  'A deeply affectionate companion that asks for daily contact — not a fit for a home that is empty all day.':
    'رفيق شديد التعلّق يطلب تواصلًا يوميًا — لا يناسب بيتًا خاليًا طوال اليوم.',
  'Affectionate and prone to separation stress, and may scream for attention. Needs independence training from week one.':
    'محبّ ومؤهّل لتوتر الفراق، وقد يصرخ طلبًا للانتباه. يحتاج تدريبًا على الاستقلال من الأسبوع الأول.',
  '60% pellets, 20% cooked vegetables, 10% low-sugar fruit, 10% nuts.':
    '60% حبيبات، 20% خضروات مطبوخة، 10% فاكهة قليلة السكر، 10% مكسرات.',
  'High play space, three hours outside the cage, and wooden toys to destroy daily.':
    'مساحة لعب كبيرة، وثلاث ساعات خارج القفص، وألعاب خشبية تُدمَّر يوميًا.',
  'Feather and skin exam, fungal screening, and a behaviour report from the hand-rearer.':
    'فحص ريش وجلد، ومسح فطري، وتقرير سلوكي من المربّي اليدوي.',
  'Very affectionate': 'كثير التعلّق',
  'Loud call': 'صياح عالٍ',
  'Needs daily time': 'يحتاج وقتًا يوميًا',
  'Sun Conure': 'الكونيور الشمسي',
  '1 year 2 months': 'سنة وشهران',
  '25–30 years': '25–30 سنة',
  'Northern South America': 'شمال أمريكا الجنوبية',
  'Sunlit colours and a sociable, playful nature — one of the best fits for a small apartment.':
    'ألوان مشمسة وطبع اجتماعي مرح — من أفضل الخيارات لشقة صغيرة.',
  'Highly social and wants to be part of everything, though its call is louder than its small size suggests.':
    'اجتماعي جدًا ويريد المشاركة في كل شيء، لكن صياحه أعلى مما يوحي حجمه.',
  '65% small pellets, 20% fresh fruit, 15% vegetables.': '65% حبيبات صغيرة، 20% فاكهة طازجة، 15% خضروات.',
  'A wide horizontal cage, a swing, and at least two hours of daily interaction.':
    'قفص أفقي واسع، وأرجوحة، وساعتان تفاعل يوميًا على الأقل.',
  'Veterinary exam, feather analysis, and hand-rearing records from three weeks of age.':
    'فحص بيطري وتحليل ريش وسجلات تربية يدوية من عمر ثلاثة أسابيع.',
  'Apartment friendly': 'مناسب للشقق',
  'Very active': 'نشيط جدًا',
  'Eclectus Parrot': 'ببغاء الإكلكتوس',
  '1 year 8 months': 'سنة وثمانية أشهر',
  '30–40 years': '30–40 سنة',
  'New Guinea and nearby islands': 'غينيا الجديدة والجزر المجاورة',
  'The calmest voice among medium parrots, with emerald plumage that glows in morning light.':
    'أهدأ صوتًا بين الببغاوات المتوسطة، بريش زمردي يتوهّج في ضوء الصباح.',
  'Calm and observant, dislikes chaos, and usually bonds deeply with one person.':
    'هادئ وملاحظ، لا يحب الفوضى، ويرتبط عادة بشخص واحد بعمق.',
  'Higher fresh ratio than most: 50% fresh, 40% pellets, 10% nuts.':
    'نسبة طازجة أعلى من غيره: 50% طازج، 40% حبيبات، 10% مكسرات.',
  '50–60% humidity, a weekly mist bath, and a quiet space away from the kitchen.':
    'رطوبة 50–60%، وحمّام رشّ أسبوعي، ومكان هادئ بعيد عن المطبخ.',
  'Full exam with digestive focus, plus a written nutrition plan.':
    'فحص كامل بتركيز على الجهاز الهضمي، وخطة تغذية مكتوبة.',
  'Relatively quiet': 'هادئ نسبيًا',
  'Fruit-forward diet': 'غذاء غني بالفاكهة',
  'Needs privacy': 'يحتاج خصوصية',
  'Blue-Fronted Amazon': 'أمازون أزرق الجبهة',
  '3 years': '3 سنوات',
  'Brazil and Bolivia': 'البرازيل وبوليفيا',
  'A strong personality with practical intelligence — loves puzzles and picks up phrases quickly.':
    'شخصية قوية وذكاء عملي — يحب الألغاز ويلتقط العبارات بسرعة.',
  'Independent and dislikes being pushed, needing clear boundaries. Social with those who earn its trust.':
    'مستقل ولا يحب الإلحاح، ويحتاج حدودًا واضحة. اجتماعي مع من يكسب ثقته.',
  '60% pellets, 25% vegetables, 10% fruit, 5% nuts.': '60% حبيبات، 25% خضروات، 10% فاكهة، 5% مكسرات.',
  'A wide cage with multiple perches, weekly puzzle toys, and two hours outside the cage.':
    'قفص واسع بمجاثم متعددة، وألعاب ألغاز أسبوعية، وساعتان خارج القفص.',
  'Liver screening, blood lipid panel, and ring-verified age documentation.':
    'فحص كبد وتحليل دهون الدم ووثائق عمر موثّقة بالحلقة.',
  'Strong personality': 'شخصية قوية',
  'Fast learner': 'سريع التعلم',
  'Senegal Parrot': 'ببغاء السنغال',
  '1 year': 'سنة',
  'West Africa': 'غرب أفريقيا',
  'Small in size, generous in heart — moderate voice and surprising intelligence.':
    'صغير الحجم، كبير القلب — صوت معتدل وذكاء مفاجئ.',
  'Playful but far less demanding of attention than a cockatoo, which suits working households.':
    'مرح لكنه أقل طلبًا للانتباه من الكوكاتو، ما يناسب الأسر العاملة.',
  'A medium cage, frequently rotated small toys, and a short daily training session.':
    'قفص متوسط، وألعاب صغيرة تُبدّل كثيرًا، وجلسة تدريب قصيرة يوميًا.',
  'General veterinary exam, feather analysis and licensed-breeder origin.':
    'فحص بيطري عام وتحليل ريش ومصدر مرخّص.',
  'Compact size': 'حجم صغير',
  'Moderate voice': 'صوت معتدل',
  'Clever and playful': 'ذكي ومرح',
  'Grey Cockatiel': 'الكوكاتيل الرمادي',
  '15–20 years': '15–20 سنة',
  Australia: 'أستراليا',
  'The best first parrot: gentle, compact and quick to train.':
    'أفضل ببغاء أول: هادئ وصغير وسريع التدريب.',
  'Friendly and whistles melodies, though may stay fearful without gradual taming. Prefers company and routine.':
    'ودود ويصفّر ألحانًا، لكنه قد يبقى خائفًا دون ترويض تدريجي. يفضّل الصحبة والروتين.',
  '60% small pellets, 25% vegetables, 15% fruit with calcium.':
    '60% حبيبات صغيرة، 25% خضروات، 15% فاكهة مع الكالسيوم.',
  'A horizontal cage, 1.5–2 cm perches, and a weekly mist bath.':
    'قفص أفقي، ومجاثم 1.5–2 سم، وحمّام رشّ أسبوعي.',
  'General exam, age records and hand-rearing notes.': 'فحص عام وسجلات عمر وملاحظات تربية يدوية.',
  'Beginner friendly': 'مناسب للمبتدئين',
  'Whistles tunes': 'يصفّر الألحان',

  /* ---------- minimum habitats ---------- */
  'A habitat at least 90 cm wide plus daily flight time': 'بيت بعرض 90 سم على الأقل مع وقت طيران يومي',
  'A 150 cm habitat or a dedicated flight room': 'بيت 150 سم أو غرفة طيران مخصّصة',
  'A 120 cm habitat with long daily companionship': 'بيت 120 سم مع رفقة يومية طويلة',
  'A 70 cm habitat with rotating enrichment': 'بيت 70 سم مع إثراء متبدّل',
  'An 80 cm habitat with a fresh-food routine': 'بيت 80 سم مع روتين طعام طازج',
  'A 90 cm habitat with an outside perch': 'بيت 90 سم مع مجثم خارجي',
  'A 65 cm habitat in a quiet corner of the home': 'بيت 65 سم في زاوية هادئة من المنزل',
  'A 60 cm habitat with daily out-of-cage time': 'بيت 60 سم مع وقت يومي خارج القفص',

  /* ---------- trust pillars & standards ---------- */
  'Veterinary health standards': 'معايير صحية بيطرية',
  'A pre-handover exam, a written report, and oversight from an avian veterinarian.':
    'فحص قبل التسليم وتقرير مكتوب وإشراف طبيب طيور.',
  'Climate-controlled KSA delivery': 'توصيل مبرّد داخل المملكة',
  'Air-conditioned crates with secured perches and travel nutrition on every shipment.':
    'حاويات مكيّفة بمجاثم مؤمّنة وتغذية سفر في كل شحنة.',
  'Specialist post-adoption guidance': 'إرشاد متخصص بعد التبنّي',
  'Two calls in the first month and lifetime WhatsApp support.': 'اتصالان في الشهر الأول ودعم واتساب مدى الحياة.',
  'Authentic global brands': 'علامات عالمية أصلية',
  'We import only from approved suppliers, and every batch carries a clear production date.':
    'نستورد فقط من موردين معتمدين، ولكل دفعة تاريخ إنتاج واضح.',
  'Permanent veterinary oversight': 'إشراف بيطري دائم',
  'A standing agreement with an avian veterinarian, and a pre-handover exam with a written report.':
    'اتفاق دائم مع طبيب طيور، وفحص قبل التسليم مع تقرير مكتوب.',
  'Ethical sourcing': 'مصدر أخلاقي',
  'Birds from licensed breeders only, with any unverified source refused regardless of the offer.':
    'طيور من مربّين مرخّصين فقط، ونرفض أي مصدر غير موثّق مهما كان العرض.',
  'Behaviour-led habitats': 'بيوت تُصمّم حول السلوك',
  'We design the habitat around the bird’s behaviour first, then the salon.':
    'نصمّم البيت حول سلوك الطائر أولًا، ثم حول الصالون.',
  'Post-handover follow-up': 'متابعة بعد التسليم',
  'Two calls in the first month, and lifetime WhatsApp support for every keeper.':
    'اتصالان في الشهر الأول، ودعم واتساب مدى الحياة لكل مربٍّ.',

  /* ---------- reviews ---------- */
  'Abdulaziz Al Shammari': 'عبدالعزيز الشمري',
  'Al Hofuf': 'الهفوف',
  'I visited three times before buying and never felt pushed. They walked me through the African Grey’s full file — and refused to sell me a cage smaller than the bird needs.':
    'زرت ثلاث مرات قبل الشراء ولم أشعر بأي ضغط. شرحوا لي ملف الرمادي الأفريقي كاملًا — ورفضوا أن يبيعوني قفصًا أصغر من حاجة الطائر.',
  'Noura Al Abdullah': 'نورة العبدالله',
  Dammam: 'الدمام',
  'The habitat reached Dammam in two days without a scratch, packed like fine furniture. Assembly took ten minutes and they collected the crate.':
    'وصل البيت إلى الدمام في يومين دون خدش، مغلّفًا كأثاث فاخر. استغرق التركيب عشر دقائق وجاؤوا لاستلام الصندوق.',
  'Al Ahsa Domed Salon Cage': 'قفص صالون الأحساء المقبّب',
  'Saad Al Qahtani': 'سعد القحطاني',
  Riyadh: 'الرياض',
  'The post-handover follow-up is what sets them apart. They called a week later about weight and sleep, and sent a revised nutrition plan at no cost.':
    'المتابعة بعد التسليم هي ما يميّزهم. اتصلوا بعد أسبوع للسؤال عن الوزن والنوم، وأرسلوا خطة تغذية معدّلة دون أي مقابل.',
  'African Grey nutrition plan': 'خطة تغذية الرمادي الأفريقي',
  'Haya Al Dosari': 'هيا الدوسري',
  Khobar: 'الخبر',
  'The nutrition is excellent with clear batch dates, and my son noticed the plumage shine within a month. I only wish smaller trial sizes were available.':
    'التغذية ممتازة بتواريخ دفعات واضحة، ولاحظ ابني لمعان الريش خلال شهر. أتمنى فقط توفر أحجام تجريبية أصغر.',
  'Oasis Nut & Fruit Blend': 'خلطة الواحة من المكسرات والفواكه',
  'Majed Al Harbi': 'ماجد الحربي',
  'Al Ahsa': 'الأحساء',
  'I booked a private visit for my daughter and we sat with the cockatoo for half an hour. It never felt like a shop — it felt like a home that knows what it is doing.':
    'حجزت زيارة خاصة لابنتي وجلسنا مع الكوكاتو نصف ساعة. لم أشعر أنه متجر — شعرت أنه بيت يعرف ما يفعله.',
  'Private showroom visit': 'زيارة خاصة للمعرض',

  /* ---------- delivery zones ---------- */
  'Al Ahsa & Al Hofuf': 'الأحساء والهفوف',
  'Same-day delivery': 'توصيل في اليوم نفسه',
  'Eastern Province (Dammam, Khobar, Jubail)': 'المنطقة الشرقية (الدمام، الخبر، الجبيل)',
  '1–2 working days': '1–2 يوم عمل',
  'Riyadh & Qassim': 'الرياض والقصيم',
  '2–3 working days': '2–3 أيام عمل',
  'Jeddah, Makkah & Madinah': 'جدة ومكة والمدينة',
  '2–4 working days': '2–4 أيام عمل',

  /* ---------- bundles ---------- */
  'Complete African Grey Welcome Suite': 'طقم الاستقبال الكامل للرمادي الأفريقي',
  'A home, cage, nutrition, toys and a written care guide — everything an African Grey needs in its first week.':
    'بيت وقفص وتغذية وألعاب ودليل عناية مكتوب — كل ما يحتاجه الرمادي الأفريقي في أسبوعه الأول.',
  'Al Ahsa domed salon cage': 'قفص صالون الأحساء المقبّب',
  'African Grey pellets 1 kg': 'حبيبات الرمادي الأفريقي 1 كجم',
  'Golden Feathers supplement': 'مكمّل الريش الذهبي',
  'Olive wood foraging ladder': 'سلّم البحث من خشب الزيتون',
  'Printed care guide': 'دليل عناية مطبوع',
  'Most requested': 'الأكثر طلبًا',
  'Oasis Nutrition Starter': 'بداية تغذية الواحة',
  'Three nutrition essentials for a full month with a medium bird, plus a ceramic measuring scoop.':
    'ثلاثة أساسيات تغذية لشهر كامل مع طائر متوسط، ومكيال سيراميك.',
  'Nut & fruit blend': 'خلطة المكسرات والفواكه',
  'Omega-3 supplement': 'مكمّل أوميغا-3',
  'Ceramic scoop': 'مكيال سيراميك',
  'Save 22%': 'وفّر 22%',
  'Salon Habitat Refresh': 'تجديد بيت الصالون',
  'A domed habitat with a palm swing and enrichment — a complete refresh of the bird’s salon corner.':
    'بيت مقبّب مع أرجوحة نخيل وإثراء — تجديد كامل لزاوية الطائر في الصالون.',
  'Palm rope swing': 'أرجوحة حبل النخيل',
  'Brass bell & leather set': 'طقم الجرس النحاسي والجلد',
  'Home assembly service': 'خدمة تركيب منزلي',
  'Al Ahsa exclusive': 'حصري للأحساء',

  /* ---------- stats & searches ---------- */
  'rare species under care': 'أنواع نادرة تحت العناية',
  'Proudly Serving Clients Across Al Hofuf & Al Ahsa': 'نفخر بخدمة عملائنا في الهفوف والأحساء',
  'years in Al Ahsa': 'عامًا في الأحساء',
  Cage: 'قفص',
  Nutrition: 'تغذية',
  Toys: 'ألعاب',

  /* ---------- page titles & descriptions (SEO) ---------- */
  'Our story · PawNest · Al Hofuf, Al Ahsa': 'قصتنا · PawNest · الهفوف، الأحساء',
  'Since 2014 in Al Hofuf, PawNest supports thoughtful care across birds, small aquarium fish, tortoises, and vetted habitats.':
    'منذ 2014 في الهفوف، تدعم PawNest العناية المدروسة بالطيور وأحواض الأسماك الصغيرة والسلاحف والمساكن المختارة.',
  'Since 2014 in Al Hofuf, PawNest raises and helps raise parrots to written veterinary, habitat and handover standards.':
    'منذ 2014 في الهفوف، تربّي PawNest الببغاوات وتساعد على تربيتها وفق معايير مكتوبة للرعاية البيطرية والبيت والتسليم.',
  'Boutique desk · PawNest': 'مكتب البوتيك · PawNest',
  'Inquiry and order desk.': 'مكتب الاستفسارات والطلبات.',
  'Birds available for inquiry · PawNest': 'طيور متاحة للاستفسار · PawNest',
  'Eight complete behaviour and health files from Al Hofuf, with a guided match that finds the bird for your home and budget.':
    'ثمانية ملفات سلوك وصحة كاملة من الهفوف، مع مطابقة موجّهة تجد الطائر المناسب لبيتك وميزانيتك.',
  'Care Journal · PawNest': 'مجلة العناية · PawNest',
  'Cart · PawNest': 'الحقيبة · PawNest',
  'Review your PawNest selection and arrange the visit or delivery.':
    'راجع اختياراتك من PawNest ورتّب الزيارة أو التوصيل.',
  'Visit the showroom · Al Hofuf, Al Ahsa · PawNest': 'زوروا المعرض · الهفوف، الأحساء · PawNest',
  'Address, opening hours, phone, WhatsApp and map for the PawNest showroom in Al Mazrouyah, Al Hofuf — book a private visit or ask a specialist.':
    'العنوان وساعات العمل والهاتف وواتساب والخريطة لمعرض PawNest في المزروعية، الهفوف — احجز زيارة خاصة أو اسأل مختصًا.',
  'PawNest · Rare parrot boutique in Al Hofuf, Al Ahsa': 'PawNest · بوتيك الببغاوات النادرة في الهفوف، الأحساء',
  'Health-documented rare parrots, architectural habitats and premium nutrition from the Al Hofuf oasis — private inquiry and climate-controlled KSA delivery.':
    'ببغاوات نادرة موثّقة صحيًا وبيوت معمارية وتغذية فاخرة من واحة الهفوف — استفسار خاص وتوصيل مبرّد داخل المملكة.',
  'Page not found · PawNest': 'الصفحة غير موجودة · PawNest',
  'That page is not part of the PawNest boutique.': 'هذه الصفحة ليست جزءًا من بوتيك PawNest.',
  'Shop · habitats, nutrition & enrichment · PawNest': 'المتجر · بيوت وتغذية وإثراء · PawNest',
  'Architectural habitats, premium nutrition and enrichment from PawNest in Al Ahsa — SAR pricing and delivery across the Kingdom.':
    'بيوت معمارية وتغذية فاخرة وإثراء من PawNest في الأحساء — بأسعار بالريال وتوصيل في أنحاء المملكة.',
  'Saved pieces · PawNest': 'القطع المحفوظة · PawNest',
  'The parrots and habitats you saved at the PawNest boutique.':
    'الببغاوات والبيوت التي حفظتها في بوتيك PawNest.',

  /* ---------- aquarium & tortoise products ---------- */
  'Oasis Rimless Aquarium — 60 L Glass & Oak Cabinet': 'حوض الواحة الزجاجي — 60 لتر مع خزانة بلوط',
  'Low-iron crystal glass 60 L aquarium on a sealed oak plinth with hidden filtration routing.':
    'حوض زجاجي فائق النقاء بسعة 60 لتر على قاعدة بلوط محكمة مع تمرير مخفي للفلترة.',
  'Engineered for living spaces and majlis corners: 8 mm optical glass, quiet rear hose routing, and a humidity-sealed solid oak stand.':
    'مصمّم لغرف المعيشة وزوايا المجالس: زجاج بصري بسماكة 8 مم، وتمرير خلفي هادئ للأنابيب، وقاعدة بلوط صلب معزولة ضد الرطوبة.',
  '60 × 35 × 35 cm (Tank) · 90 cm stand': '60 × 35 × 35 سم (الحوض) · قاعدة 90 سم',
  'Low-iron optical glass · solid oak · brass trim': 'زجاج بصري منخفض الحديد · بلوط صلب · لمسات نحاس',
  'Weekly 20% water change & glass wipe': 'تغيير 20% من الماء أسبوعيًا ومسح الزجاج',
  'Prepared & leak-tested in Al Hofuf': 'مُجهّز ومُختبر ضد التسرب في الهفوف',
  Aquarium: 'حوض مائي',

  'Silent Canister & Glass Lily Filter Set': 'طقم الفلتر الصامت وأنابيب الزجاج الشفافة',
  'Borosilicate lily pipes, sintered bio-media rings, and a whisper-quiet circulation pump.':
    'أنابيب زجاجية مصقولة، وحلقات ترشيح بيولوجي، ومضخة تدوير فائقة الهدوء.',
  'Maintains gentle surface agitation and biological clarity without noisy splashing in calm home salons.':
    'يحافظ على حركة سطحية لطيفة ونقاء بيولوجي دون صوت أو تناثر في الصالونات الهادئة.',
  'Flow rate': 'معدل التدفق',
  '450 L/h adjustable': '450 لتر/ساعة قابل للتعديل',
  'Borosilicate glass · sintered ceramic media': 'زجاج البوروسيليكات · وسائط سيراميك مسامية',
  'Rinse mechanical sponge in tank water monthly': 'شطف الإسفنجة الميكانيكية بماء الحوض شهريًا',
  'Two-year pump warranty': 'ضمان سنتين على المضخة',

  'Brass-Mount Full-Spectrum Aquarium LED & Water Care Kit':
    'إضاءة LED كاملة الطيف بحامل نحاسي وطقم العناية بالماء',
  'Programmable sunrise-to-moonlight LED bar paired with trace mineral water conditioner.':
    'وحدة إضاءة قابلة للبرمجة من الشروق إلى ضوء القمر مع محلول معالجة المياه والمعادن.',
  'Brings out natural fish colours and healthy aquatic plant growth while avoiding harsh blue glare.':
    'تُبرز الألوان الطبيعية للأسماك ونمو النباتات المائية مع تفادي الوهج الأزرق القاسي.',
  '45–65 cm extendable bracket': 'حامل قابل للتمديد 45–65 سم',
  'Anodised aluminium · brushed brass mounts': 'ألومنيوم مؤكسد · حوامل نحاس مصقول',
  'Wipe lens dry weekly': 'مسح العدسة جافة أسبوعيًا',
  'One-year warranty': 'ضمان سنة واحدة',

  'Al Ahsa Sandstone & Oak Tortoise Terrarium': 'موطن السلحفاة من الحجر الرملي والبلوط — الأحساء',
  'Ventilated glass-and-oak tabletop habitat sized for juvenile Mediterranean tortoises.':
    'مسكن طاولة مهوّى من الزجاج والبلوط بمقاس مناسب للسلاحف المتوسطية الصغيرة.',
  'Combines unobstructed viewing, deep substrate tray depth for natural digging, and top mesh mounts for heat & UVB lamps.':
    'يجمع بين رؤية واضحة، وعمق تربة ملائم للحفر الطبيعي، وشبك علوي لتثبيت مصابيح الحرارة وUVB.',
  '110 × 55 × 45 cm': '110 × 55 × 45 سم',
  'Solid oak frame · tempered glass · steel ventilation mesh':
    'إطار بلوط صلب · زجاج مقسّى · شبك تهوية فولاذي',
  'Spot-clean daily; refresh substrate quarterly': 'تنظيف يومي للبقع وتجديد الفرشة كل 3 أشهر',
  'Built in the Al Ahsa workshop': 'مصنوع في ورشة الأحساء',
  'Tortoise Habitat': 'مسكن سلاحف',

  'Matte Brass UVB Basking Dome & Climate Kit': 'طقم مصباح التشميس UVB النحاسي ومقياس المناخ',
  'Ceramic-socket brass lamp dome with calibrated digital thermometer-hygrometer.':
    'عاكس نحاسي بمقبس خزفي مقاوم للحرارة مع مقياس رقمي دقيق للحرارة والرطوبة.',
  'Supports shell health and calcium synthesis with stable warm basking temperatures and clear humidity monitoring.':
    'يدعم صحة الصدفة وامتصاص الكالسيوم بدرجة تشميس مستقرة ومراقبة واضحة للرطوبة.',
  'Brass dome · UVB bulb guide · digital sensor': 'عاكس نحاسي · دليل لمبة UVB · حساس رقمي',
  'Heat-rated ceramic socket · brushed brass shade': 'مقبس خزفي مقاوم للحرارة · عاكس نحاس مصقول',
  'Replace UVB bulb every 6 months': 'استبدال لمبة UVB كل 6 أشهر',
  'Veterinary-recommended setup': 'تجهيز موصى به بيطريًا',

  'Tortoise Timber Hide & Ceramic Feeding Dish Set': 'مخبأ الخشب الطبيعي وأطباق تغذية السلحفاة الخزفية',
  'Low-lip stoneware food and soaking dishes paired with an untreated natural bark shelter.':
    'أطباق خزفية منخفضة الحافة للطعام والماء مع مخبأ لحاء طبيعي غير معالج.',
  'Shallow dishes keep substrate out of greens and allow easy tortoise entry for hydration.':
    'الأطباق الضحلة تبقي التربة بعيدة عن الورقيات وتسهّل دخول السلحفاة للترطيب.',
  '2 stoneware dishes · carved bark shelter': 'طبقان خزفيان · مخبأ لحاء طبيعي منحوت',
  'Food-safe glazed ceramic · untreated natural bark': 'سيراميك مزجّج آمن غذائيًا · لحاء طبيعي غير معالج',
  'Wash dishes daily with warm water': 'غسل الأطباق يوميًا بماء دافئ',
  'Curated by PawNest': 'مختار من PawNest',
  'Al Hofuf Showroom': 'معرض الهفوف',

  /* ---------- showroom pills ---------- */
  'Mon–Thu, Sat–Sun': 'الاثنين–الخميس، السبت–الأحد',
  Fri: 'الجمعة',
  'Al Mazrouyah': 'المزروعية',
  /* ---------- Aseel knowledge base (Arabic) ---------- */
  'For a first bird, start with a hand-raised cockatiel, Senegal parrot or sun conure. They are social, forgiving of routine mistakes and live comfortably in a home-sized habitat. Tell me how much daily time you have and whether the home is quiet, and I will narrow it down — or open the bird matcher on the Birds page for a three-question recommendation.':
    'لأول طائر، ابدأ بكورتيلا أو ببغاو السنغال أو سين كونور مربّاة باليد. هي اجتماعية، تتسامح مع أخطاء الروتين، وتعيش براحة في بيت بحجم المنزل. أخبرني كم وقت يمكنك تخصيصه يوميًا وهل المنزل هادئ، وسأضيّق الخيارات — أو افتح مطابق الطيور في صفحة الطيور لتوصية بثلاثة أسئلة.',
  'A Congo African Grey starts at SAR 8,500. The handover includes a full veterinary exam, blood and feather analysis, a written health report and a starter nutrition pack. Every bird is inquiry-only, so the final figure is confirmed in person at the showroom.':
    'يبدأ الرمادي الأفريقي (الكونغو) من 8,500 ر.س. التسليم يشمل فحصًا بيطريًا كاملًا وتحليل دم وريش وتقريرًا صحيًا مكتوبًا ومجموعة تغذية بداية. كل طائر للاستفسار الخاص، لذا يُؤكَّد السعر فعليًا في المعرض.',
  'Birds are never sold through a checkout. Each one is listed for private inquiry so we can meet you, confirm the home, and match temperament before handover. Supplies, habitats and food can be ordered normally through the bag and WhatsApp.':
    'لا تُباع الطيور عبر الدفع (checkout). كل واحد مُدرج للاستفسار الخاص حتى نلتقي بك، ونؤكّد المنزل، ونطابق المزاج قبل التسليم. المستلزمات والبيوت والغذاء يمكن طلبها عاديًا عبر الحقيبة وواتساب.',
  'Yes. Every parrot in the collection is hand-raised and socialised before it is listed. The care file records how it was raised, what it eats and how it reacts to handling. We always recommend an introduction visit so you can see the temperament yourself.':
    'نعم. كل ببغاو في المجموعة مربّى باليد ومألف قبل إدراجه. ملف العناية يسجل كيف رُبّي وما يأكل وكيف يتفاعل مع المعالجة. نوصي دائمًا بزيارة تعريفية لترى المزاج بنفسك.',
  'As a rule: cockatiel from 60 cm wide, Senegal from 65 cm, sun conure from 70 cm, African Grey and Eclectus from 80–90 cm, and a macaw or cockatoo from 120–150 cm with daily flight time. Width matters more than height. The habitat pages list the species each piece is sized for.':
    'كقاعدة: كورتيلا من 60 سم عرضًا، سنغال من 65 سم، سين كونور من 70 سم، الرمادي الأفريقي وإيكلكتس من 80–90 سم، وماكاو أو كاكتو من 120–150 سم مع وقت طيران يومي. العرض أهم من الارتفاع. صفحات البيوت تسرد الأنواع التي يُقاس لها كل قطعة.',
  'Yes — we deliver supplies and habitats across Al Ahsa, Dammam, Khobar and Riyadh, with free delivery on larger orders. Live birds are handed over in person or delivered by a member of our team after the visit; they are never shipped as a parcel. Share your city and I will confirm the window.':
    'نعم — نوصّل المستلزمات والبيوت عبر الأحساء والدمام والخبر والرياض، مع توصيل مجاني للطلبات الأكبر. الطيور الحية تُسلَّم حضوريًا أو يوصلها أحد فريقنا بعد الزيارة؛ لا تُشحن كطرد. شارك مدينتك وسأؤكّد الموعد.',
  'Add what you need to the bag, enter your name and phone, then choose “Complete on WhatsApp”. The site prepares your order summary and gives you a reference such as PN-26-0001; nothing is charged online. A specialist confirms stock, delivery and payment with you in the chat.':
    'أضف ما تحتاجه إلى الحقيبة، أدخل اسمك ورقمك، ثم اختر «أتمّ على واتساب». يُعدّ الموقع ملخص طلبك ويعطيك مرجعًا مثل PN-26-0001؛ لا يُفرض أي مبلغ على الموقع. أخصائي يؤكد المخزون والتوصيل والدفع معك في المحادثة.',
  'Bank transfer, mada and cash on collection at the Al Hofuf showroom. Card details are never entered on this site — the order is finalised with a specialist. For birds, a reservation deposit is agreed after the introduction visit.':
    'تحويل بنكي، ومدى، ونقدًا عند الاستلام في معرض الهفوف. لا تُدخل بيانات بطاقة على هذا الموقع — يُنهى الطلب مع أخصائي. للطيور، يُتفق على عربون حجز بعد زيارة التعريف.',
  'Of course. Private visits run in 45-minute slots so the birds stay calm. Bring the family if you like — we ask that children stay with an adult. Book through the Visit page or send a WhatsApp message and we will confirm the same day.':
    'بالطبع. الزيارات الخاصة في فترات 45 دقيقة حتى تبقى الطيور هادئة. يمكنك إحضار العائلة — نطلب أن يبقى الأطفال برفقة بالغ. احجز عبر صفحة الزيارة أو أرسل رسالة واتساب وسنؤكد في اليوم نفسه.',
  'Every bird is handed over with a veterinary exam, blood and feather analysis, and a written report. We also include a 14-day post-handover consultation with our avian vet, and the care file explains the diet and sleep routine it is used to.':
    'كل طائر يُسلَّم مع فحص بيطري وتحليل دم وريش وتقرير مكتوب. نشمل أيضًا استشارة 14 يومًا بعد التسليم مع طبيب طيورنا، وملف العناية يشرح النظام الغذائي وروتين النوم الذي اعتاده.',
  'A balanced base is roughly 65% species pellets, 25% leafy greens and fruit, and 10% raw nuts — adjusted for the species. African Greys need particular attention to calcium and vitamin A. Our cold-pressed pellets and foraging mixes are on the Food & Nutrition shelf.':
    'قاعدة متوازنة هي تقريبًا 65% حبيبات خاصة بال نوع، 25% أوراق خضراء وفواكه، 10% مكسرات خام — مع تعديل حسب النوع. الرمادي الأفريقي يحتاج عناية خاصة بالكالسيوم وفيتامين A. حبيباتنا معصورة على البارد وخلطات البحث عن غذاء على رف Food & Nutrition.',
  'We offer nail and beak checks, bathing guidance and feather-condition advice at the showroom. We do not clip wings as a routine service — flight is part of a bird’s wellbeing, and we will talk through the alternatives with you first.':
    'نقدم فحوصًا للأظافر والمنقار، وإرشادات للحمام، ونصائح لحالة الريش في المعرض. لا نقص الأجنحة كخدمة روتينية — الطيران جزء من رفاهية الطائر، وسنتحدث أولًا عن البدائل.',
  'Unopened care products and habitats can be returned within seven days with the receipt. Live birds are not returnable — instead we work with you on placement, diet and behaviour support so the match succeeds. If something is wrong with an order, message us with the reference and we will fix it.':
    'يمكن إرجاع منتجات العناية غير المفتوحة والبيوت خلال سبعة أيام مع الإيصال. الطيور الحية غير قابلة للإرجاع — بدلًا من ذلك نعمل معك على التوطين والغذاء والسلوك حتى ينجح المطابق. إذا كان هناك خطأ في طلب، راسلنا بالمرجع وسنصلحه.',
  'Yes, on assessment. Send a short note with the species, age, health history and the reason for rehoming, and our team will arrange a conversation. Birds are never resold without a full veterinary check and a quarantine period.':
    'نعم، بعد تقييم. أرسل ملاحظة قصيرة مع النوع والعمر والتاريخ الصحي وسبب إعادة التوطين، ويرتب فريقنا محادثة. لا تُباع الطيور مجددًا دون فحص بيطري كامل وفترة حجر.',

};

export default contentAr;
