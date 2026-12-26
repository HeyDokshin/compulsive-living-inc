# Референсы видов (этап 32)

Откуда взяты форма, окраска и место обитания 40 видов, добавленных к прежним 28 рыбам и 34 насекомым. Названия и описания сверены со статьями по ссылкам, силуэты и окраска — с фотографиями оттуда же. В игру фотографии не входят.

Упрощения: размеры сжаты, чтобы вид был узнаваем рядом с игроком; рыбы клюют круглый год; виды разных материков живут на одном острове, а налим, хариус и другие — в обычной реке.

Модели строит `tools/models/collection.py`: рыбы — `fish.py` (пресная вода) и `fish_sea.py` (море) словами из `fish_kit.py`: линии спины, брюха и толщины по длине тела, жаберная крышка, чешуя, рисунок (`band`, `stripe`, `patch`, `dapple`, `dots`), плавники с лучами, глаза; насекомые — `insects.py`. Мера рыбы — сотые доли длины тела от корня хвоста (0) до носа (100). Осьминог, кальмар, скат, морской конёк — тот же построитель с щупальцами и крыльями.

## Партия 1 · реки

| Вид | Латинское название | Где живёт | Что видно на модели |
| --- | --- | --- | --- |
| Уклейка (`bleak`) | [_Alburnus alburnus_](<https://en.wikipedia.org/wiki/Common_bleak>) | река | тонкая, серебристая, спина сине-зелёная; спинной плавник сдвинут к хвосту |
| Язь (`ide`) | [_Leuciscus idus_](<https://en.wikipedia.org/wiki/Ide_(fish)>) | река | высокое тело, крупная светлая чешуя, красноватые нижние плавники |
| Голавль (`chub`) | [_Squalius cephalus_](<https://en.wikipedia.org/wiki/Squalius_cephalus>) | река | брусковатое тело, широкий лоб, сетка чешуи; красные только нижние плавники |
| Хариус (`grayling`) | [_Thymallus thymallus_](<https://en.wikipedia.org/wiki/Thymallus_thymallus>) | река | высокий красный спинной плавник-парус, тёмные точки у головы |
| Судак (`zander`) | [_Sander lucioperca_](<https://en.wikipedia.org/wiki/Zander>) | река | длинный, два спинных плавника, поперечные полосы, светлый глаз |
| Налим (`burbot`) | [_Lota lota_](<https://en.wikipedia.org/wiki/Burbot>) | река | мраморный рисунок, длинные плавники вдоль хвоста, один усик на подбородке |
| Пескарь (`gudgeon`) | [_Gobio gobio_](<https://en.wikipedia.org/wiki/Gobio_gobio>) | река | ряд тёмных пятен вдоль бока, два усика, плоское брюхо |
| Голец (`arctic_char`) | [_Salvelinus alpinus_](<https://en.wikipedia.org/wiki/Arctic_char>) | река | огненное брюхо, светлые крапинки, белая кайма нижних плавников |

## Партия 2 · реки и пруды

| Вид | Латинское название | Где живёт | Что видно на модели |
| --- | --- | --- | --- |
| Краснопёрка (`rudd`) | [_Scardinius erythrophthalmus_](<https://en.wikipedia.org/wiki/Common_rudd>) | пруд | золотистая, алые плавники, спинной сдвинут к хвосту |
| Колюшка (`stickleback`) | [_Gasterosteus aculeatus_](<https://en.wikipedia.org/wiki/Three-spined_stickleback>) | пруд | три отдельные колючки, тонкий хвост; брачный наряд самца: красное брюхо, голубой глаз |
| Солнечная рыба (`pumpkinseed`) | [_Lepomis gibbosus_](<https://en.wikipedia.org/wiki/Pumpkinseed>) | пруд | почти круглая, голубые и оранжевые пятна, чёрное «ухо» с красной точкой |
| Белый амур (`grass_carp`) | [_Ctenopharyngodon idella_](<https://en.wikipedia.org/wiki/Grass_carp>) | пруд | длинное тело, сетка чешуи, тёмные плавники, глаз низко |
| Змееголов (`snakehead`) | [_Channa argus_](<https://en.wikipedia.org/wiki/Northern_snakehead>) | пруд | плоская голова, плавник вдоль всей спины, крупные тёмные пятна |
| Панцирник (`longnose_gar`) | [_Lepisosteus osseus_](<https://en.wikipedia.org/wiki/Longnose_gar>) | река | очень длинное узкое рыло, спинной и анальный плавники у самого хвоста |
| Минога (`river_lamprey`) | [_Lampetra fluviatilis_](<https://en.wikipedia.org/wiki/European_river_lamprey>) | река | змеевидная, без парных плавников, ряд жаберных отверстий, рот-присоска |
| Веслонос (`paddlefish`) | [_Polyodon spathula_](<https://en.wikipedia.org/wiki/American_paddlefish>) | река | плоское рыло-весло, гладкая серая кожа, вильчатый хвост |

## Партия 3 · море

| Вид | Латинское название | Где живёт | Что видно на модели |
| --- | --- | --- | --- |
| Морской конёк (`seahorse`) | [_Hippocampus hippocampus_](<https://en.wikipedia.org/wiki/Short-snouted_seahorse>) | море | стоит вертикально, закрученный хвост, кольца на теле |
| Морской петух (`tub_gurnard`) | [_Chelidonichthys lucerna_](<https://en.wikipedia.org/wiki/Tub_gurnard>) | море | крупная голова, синие плавники-крылья, «пальцы» под грудью |
| Сарган (`garfish`) | [_Belone belone_](<https://en.wikipedia.org/wiki/Garfish>) | море | игла с длинным клювом, зелёно-синяя спина |
| Солнечник (`john_dory`) | [_Zeus faber_](<https://en.wikipedia.org/wiki/John_Dory>) | море | плоский диск, тёмное пятно со светлым ободком, длинные лучи на спине |
| Крылатка (`lionfish`) | [_Pterois volitans_](<https://en.wikipedia.org/wiki/Red_lionfish>) | море | красно-белые полосы, отдельные лучи спины, веера грудных плавников |
| Луна-рыба (`ocean_sunfish`) | [_Mola mola_](<https://en.wikipedia.org/wiki/Ocean_sunfish>) | море | круглое тело без хвоста, два высоких плавника сзади, волнистая кайма |
| Голубой хирург (`blue_tang`) | [_Paracanthurus hepatus_](<https://en.wikipedia.org/wiki/Paracanthurus>) | море | синий овал, чёрная «палитра» на боку, жёлтый хвост |
| Меч-рыба (`swordfish`) | [_Xiphias gladius_](<https://en.wikipedia.org/wiki/Swordfish>) | море | плоский меч, серповидные спинной плавник и хвост |

## Партия 4 · крылатые

| Вид | Латинское название | Где живёт | Что видно на модели |
| --- | --- | --- | --- |
| Адмирал (`red_admiral`) | [_Vanessa atalanta_](<https://en.wikipedia.org/wiki/Vanessa_atalanta>) | цветы | чёрные крылья, алая лента и край, белые пятна на концах |
| Траурница (`mourning_cloak`) | [_Nymphalis antiopa_](<https://en.wikipedia.org/wiki/Nymphalis_antiopa>) | цветы | вишнёвые крылья, кремовая кайма, ряд синих точек |
| Аполлон (`apollo`) | [_Parnassius apollo_](<https://en.wikipedia.org/wiki/Apollo_(butterfly)>) | цветы | белые крылья, чёрные пятна, красные глазки на задних |
| Зорька (`orange_tip`) | [_Anthocharis cardamines_](<https://en.wikipedia.org/wiki/Anthocharis_cardamines>) | цветы | белая, у самца оранжевые концы передних крыльев |
| Пестрянка (`six_spot_burnet`) | [_Zygaena filipendulae_](<https://en.wikipedia.org/wiki/Six-spot_burnet>) | цветы | узкие сложенные крылья, красные пятна, усики с булавами |
| Мёртвая голова (`deaths_head_moth`) | [_Acherontia atropos_](<https://en.wikipedia.org/wiki/Acherontia_atropos>) | воздух | длинные тёмные крылья, жёлтые задние, полосатое толстое тело, рисунок на спинке |
| Златоглазка (`lacewing`) | [_Chrysoperla carnea_](<https://en.wikipedia.org/wiki/Chrysoperla_carnea>) | воздух | зелёное тонкое тело, две пары прозрачных крыльев, золотые глаза |
| Журчалка (`hoverfly`) | [_Episyrphus balteatus_](<https://en.wikipedia.org/wiki/Episyrphus_balteatus>) | цветы | одна пара крыльев, плоское полосатое брюшко, большие красноватые глаза |

## Партия 5 · жуки и другие

| Вид | Латинское название | Где живёт | Что видно на модели |
| --- | --- | --- | --- |
| Альпийский усач (`rosalia_longicorn`) | [_Rosalia alpina_](<https://en.wikipedia.org/wiki/Rosalia_longicorn>) | деревья | голубой, чёрные пятна, полосатые усы длиннее тела |
| Золотистая жужелица (`golden_ground_beetle`) | [_Carabus auratus_](<https://en.wikipedia.org/wiki/Carabus_auratus>) | камни | золотисто-зелёные рёбра на надкрыльях, рыжие ноги |
| Жук-скакун (`tiger_beetle`) | [_Cicindela campestris_](<https://en.wikipedia.org/wiki/Cicindela_campestris>) | пляж | зелёный, светлые пятна, длинные ноги, светлые челюсти |
| Лесной навозник (`dor_beetle`) | [_Anoplotrupes stercorosus_](<https://en.wikipedia.org/wiki/Anoplotrupes_stercorosus>) | трава | круглый, чёрно-синий с отливом, бороздки |
| Уховёртка (`earwig`) | [_Forficula auricularia_](<https://en.wikipedia.org/wiki/Forficula_auricularia>) | камни | длинное бурое тело, клещи на конце брюшка |
| Палочник (`stick_insect`) | [_Bacillus rossius_](<https://en.wikipedia.org/wiki/Bacillus_rossius>) | деревья | тонкая зелёная «палочка» на длинных ногах |
| Жук-плавунец (`diving_beetle`) | [_Dytiscus marginalis_](<https://en.wikipedia.org/wiki/Great_diving_beetle>) | вода | гладкий овал с жёлтым краем, задние ноги-вёсла |
| Муравьиный лев (`antlion`) | [_Euroleon nostras_](<https://en.wikipedia.org/wiki/Euroleon_nostras>) | воздух | похож на стрекозу: длинные крапчатые крылья, короткие усики с булавой |
