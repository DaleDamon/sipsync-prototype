// Corrections read from each restaurant's own current menu, 27 Dec 2026.
// "- producer|year|price"  "~ producer|year|price > key=value;key=value"  "+ producer|varietal|region|year|type|price|glass|word on the menu line"
exports.SECTIONS = [ // whole sections printed under one bottle size: [restaurant, file.page, from, to, size]
  ['Hugo', '0.21', '1.5', null, '1.5L'],
  ['Gibson', '0.8', 'MAGN', '^3 LITRE', '1.5L'], ['Gibson', '0.8', '^3 LITRE', '^18 LITRE', '3L'], ['Gibson', '0.8', '^18 LITRE', null, '18L'],
  ['Gibson', '0.9', 'MAGN', '^3 LITRE', '1.5L'], ['Gibson', '0.9', '^3 LITRE', '^18 LITRE', '3L'], ['Gibson', '0.9', '^18 LITRE', null, '18L'],
  ['Tavern on', '6.32', 'M A G N U M', null, '1.5L'], ['Tavern on', '6.4', '3 7 5', null, '375ml'],
];
exports.DATA = {
Hugo: `
- Bedrock|2024|85
- Delaporte|2025|95
- Poyferr|2018|322
- Poyferr|2010|495
- COS|2024|68
- Egly|2020|355
- Egly||355
- Silver Oak|2020|475
- Opus One|2022|625
- Pingus|2020|1266
- Brancott|2025|45
- Dunn|2019|545
x Carleone|2023|70
+ Montenidoli|Sangiovese 'Il Garrulo'|Chianti Colli Senesi, Tuscany, Italy|2023|red|60||Garrulo
+ Telmont|Reserve Brut Rosé|Champagne, France||sparkling|149||Telmont
+ Bollinger|Special Cuvée Brut|Champagne, France||sparkling|192||Bollinger
+ Eden Rift|Chardonnay 'Estate'|Cienega Valley, California|2022|white|105||Rift
+ Lonesome Rock|Chardonnay|Willamette Valley, Oregon|2023|white|130||Lonesome
+ Cobb|Chardonnay 'H. Klopp Vineyard'|Sonoma Coast, California|2023|white|150||Klopp
+ Bedrock|Sauvignon Blanc|Sonoma Valley, California|2025|white|70||Bedrock
+ Emile Beyer|Pinot Gris 'Les Prémices'|Alsace, France|2024|white|65||Beyer
+ Do Ferreiro|Albariño|Rías Baixas, Spain|2024|white|80||Ferreiro
+ Schloss Vollrads|Riesling Kabinett|Rheingau, Germany|2022|white|115||Vollrads
+ Domaine Matrot|Puligny-Montrachet 1er Cru 'Les Chalumeaux' (Chardonnay)|Burgundy, France|2023|white|450||Chalumeaux
+ Confuron-Cotetidot|Vosne-Romanée 1er Cru 'Les Suchots' (Pinot Noir)|Burgundy, France|2009|red|495||Suchots
+ Patricia Green Cellars|Pinot Noir 'Estate'|Ribbon Ridge, Oregon|2023|red|80||Patricia
+ Emeritus|Pinot Noir 'Hallberg Ranch'|Russian River Valley, California|2022|red|125||Emeritus
+ Cobb|Pinot Noir 'Coastlands Vineyard'|Sonoma Coast, California|2021|red|195||Coastlands
+ Beaux Frères|Pinot Noir 'Beaux Frères Vineyard'|Willamette Valley, Oregon|2023|red|300||Beaux
+ Sea Smoke|Pinot Noir 'Ten'|Sta. Rita Hills, California|2023|red|325||Smoke
+ COS|Cerasuolo di Vittoria (Nero d'Avola/Frappato)|Sicily, Italy|2023|red|80||Cerasuolo
+ Occhipinti|Frappato|Sicily, Italy|2024|red|95||Occhipinti
+ Domaine Brun Avril|Châteauneuf-du-Pape (Grenache blend)|Rhône Valley, France|2021|red|120||Avril
+ Paul Jaboulet Aîné|Hermitage 'La Chapelle' (Syrah)|Rhône Valley, France|2021|red|135||Chapelle
+ M. Chapoutier|Hermitage 'L'Ermite' (Syrah)|Rhône Valley, France|2013|red|300||Ermite
+ Siro Pacenti|Brunello di Montalcino Riserva 'PS' (Sangiovese)|Tuscany, Italy|2019|red|725||Pacenti
+ Biondi-Santi|Brunello di Montalcino Riserva (Sangiovese)|Tuscany, Italy|2018|red|2000||Biondi
+ Tolaini|Cabernet Sauvignon 'Valdisanti'|Tuscany, Italy|2022|red|100||Tolaini
+ Dal Forno Romano|Amarone della Valpolicella (Corvina blend)|Veneto, Italy|2009|red|1350||Forno
+ Château La Croix Bonis|Saint-Estèphe (Cabernet Sauvignon blend)|Bordeaux, France|2020|red|80||Bonis
+ Château Belgrave|Haut-Médoc (Cabernet Sauvignon blend)|Bordeaux, France|2015|red|140||Belgrave
+ Château Latour|Pauillac de Château Latour (Cabernet Sauvignon blend)|Pauillac, Bordeaux, France|2019|red|280||Latour
+ Château Léoville Barton|Saint-Julien (Cabernet Sauvignon blend)|Bordeaux, France|2019|red|375||Barton
+ Heitz Cellar|Cabernet Sauvignon|Napa Valley, California|2022|red|165||Heitz
+ Chappellet|Cabernet Sauvignon|Napa Valley, California|2022|red|195||Chappellet
+ Frog's Leap|Cabernet Sauvignon|Rutherford, Napa Valley, California|2021|red|150||Leap
+ Chimney Rock|Cabernet Sauvignon|Stags Leap District, Napa Valley, California|2023|red|168||Chimney
+ Obsidian|Cabernet Sauvignon 'Half Mile'|Red Hills Lake County, California|2022|red|180||Obsidian
+ Silver Oak|Cabernet Sauvignon|Alexander Valley, California|2022|red|205||Oak
+ Bevan Cellars|Cabernet Sauvignon 'Ontogeny'|Napa Valley, California|2023|red|220||Bevan
+ Caymus|Cabernet Sauvignon|Napa Valley, California|2023|red|220||Caymus
+ Darioush|Cabernet Sauvignon|Napa Valley, California|2022|red|235||Darioush
+ Mount Eden Vineyards|Cabernet Sauvignon 'Estate'|Santa Cruz Mountains, California|2019|red|250||Eden
+ Turnbull|Cabernet Sauvignon 'Reserve'|Oakville, Napa Valley, California|2022|red|275||Turnbull
+ Silver Oak|Cabernet Sauvignon|Napa Valley, California|2020|red|280||Oak
+ Plumpjack|Cabernet Sauvignon|Oakville, Napa Valley, California|2022|red|295||Plumpjack
+ Ramey|Cabernet Sauvignon 'Pedregal Vineyard'|Oakville, Napa Valley, California|2014|red|460||Ramey
+ Caymus|Cabernet Sauvignon 'Special Selection'|Napa Valley, California|2020|red|470||Caymus
+ Barnett|Cabernet Sauvignon 'Rattlesnake'|Spring Mountain District, Napa Valley, California|2022|red|550||Barnett
+ Colgin|Cabernet Sauvignon blend 'Jubilation'|Napa Valley, California|2023|red|600||Jubilation
+ Peter Michael|Cabernet Sauvignon 'Au Paradis'|Oakville, Napa Valley, California|2022|red|675||Paradis
+ Staglin|Cabernet Sauvignon 'Estate'|Rutherford, Napa Valley, California|2023|red|815||Staglin
+ Bond|Cabernet Sauvignon 'Pluribus'|Napa Valley, California|2022|red|2400||Pluribus
+ Promontory|Cabernet Sauvignon blend|Napa Valley, California|2019|red|2900||Promontory
+ Stag's Leap Wine Cellars|Cabernet Sauvignon 'Artemis' 1.5L|Napa Valley, California|2022|red|295||Artemis
+ Marcel Lapierre|Morgon (Gamay) 1.5L|Beaujolais, France|2023|red|300||Lapierre
+ Silver Oak|Cabernet Sauvignon 1.5L|Alexander Valley, California|2022|red|365||Oak
+ Caymus|Cabernet Sauvignon 1.5L|Napa Valley, California|2023|red|375||Caymus
+ Domaine de la Côte|Pinot Noir 1.5L|Sta. Rita Hills, California|2024|red|900||Côte
+ Taylor Fladgate|Tawny Port|Douro, Portugal|1975|dessert|0|55|Fladgate`,
'El Che': `
- Zuccardi|2022|195
- Alto Cedro|2022|62
- Zaha|2021|85
- Tinto Negro|2020|230
- Errazuriz|2019|52
- Pedro Parra|2015|130
- Catena Zapata|2008|350
- Catena Zapata|2005|360
- Zorzal|2010|140
- Otronia|2021|275
- Michelini|2020|250
- Michelini|2019|160
- Achaval|2019|315
- Achaval|2020|90
- Cheval des Andes|2020|295
~ VIK|2023|240 > price=100
- Lapostolle|2001|1000
- San Pablo.*Sauvignon Blanc|2022|82
- Mendel|2018|263
- Mendel|2006|200
- Mendel|2020|128
- Los Vascos.*Cinsault|2022|110
- Wapisa|2022|70
- Garzon 'Reserva'.*Pinot Noir$|2025|88
- Catena Alta|2023|89
- Cuarzo|2020|62
- Maal|2019|130
- Trivento|2018|250
- Zuccardi.*Malbec|2021|78
- Zuccardi.*Malbec|2022|78
~ Cobos|2018|600 > price=800
- Fallabrino|2025|60
- Siesta|2019|94
- Decero|2019|85
- Cayetana|2022|75
- Terrazas|2012|260
- Maita|2023|62
~ Verdejo|2021|88 > price=85;glassPrice=
- Garcia.*Pais|2023|88
~ Bramare|2022|95 > year=2023;price=98;glassPrice=20
- Finis Terrae|2017|72
- Inseparable|2021|130
- Super Uco|2014|148
~ Kal.s|2018|105 > year=2017
~ Paso de Piedra|2021|85 > year=2022;price=83;glassPrice=17
~ Zuccardi.*Cabernet Franc|2020|65 > year=2023
~ Gran Bosque|2021|135 > year=2022
~ Pedro Parra|2022|180 > year=2023;varietal=Cinsault 'Miles'
~ Catena Family|2024|88 > price=78;glassPrice=16;varietal=Cabernet Sauvignon 'High Mountain Vines'
+ Laberinto|Sauvignon Blanc 'Cenizas'|Maule Valley, Chile|2025|white|88|18|Cenizas
+! Bodega Garzon|Albariño 'Reserva'|Maldonado, Uruguay|2025|white|68|14|ALBARI
+ Roberto Henriquez|País 'Rivera del Notro Tinto'|Bío-Bío Valley, Chile|2025|red|88|18|Notro
+ Kingston Family Vineyards|Sauvignon Blanc 'CJ's Barrel'|Casablanca Valley, Chile|2018|white|65||KINGSTON
+ Michelini i Mufatto|Semillón 'Balsa de Piedra'|Uco Valley, Argentina|2020|white|60||Balsa
+ Viña Cobos|Malbec|Mendoza, Argentina|2019|red|800||COBOS
+ Viña Alicia|Malbec 'Las Compuertas'|Luján de Cuyo, Argentina|2020|red|98||Compuertas
+ Lamadrid|Malbec 'Gran Reserva'|Luján de Cuyo, Argentina|2021|red|80||LAMADRID
+ Per Se|Malbec 'Inseparable'|Uco Valley, Argentina|2023|red|140||Inseparable
+ Per Se|Malbec 'Inseparable'|Uco Valley, Argentina|2022|red|130||Inseparable
+ Zuccardi Family|Malbec 'Poligonos'|Paraje Altamira, Uco Valley, Argentina|2023|red|78||Poligonos
+ Achaval-Ferrer|Malbec 'Finca Altamira'|Uco Valley, Argentina|2020|red|315||Altamira
+ Altamira de los Andes|Malbec 'Dama de los Andes'|Uco Valley, Argentina|2022|red|80||Dama
+ Zaha|Malbec 'Toko Vineyard'|Paraje Altamira, Uco Valley, Argentina|2021|red|90||Toko
+ Domaine Nico|Pinot Noir 'Grand Mere'|Uco Valley, Argentina|2022|red|89||Mere
+! Domaine Nico|Pinot Noir 'Grand Pere'|Uco Valley, Argentina|2022|red|89||Pere
+ Domaine Nico|Pinot Noir 'Le Paradis'|Uco Valley, Argentina|2016|red|850||Paradis
+ Domaine Nico|Pinot Noir 'Le Paradis'|Uco Valley, Argentina|2018|red|850||Paradis
+ Comahue|Pinot Noir 'Estate'|Patagonia, Argentina|2025|red|70||COMAHUE
+ Estancia Uspallata|Pinot Noir|Mendoza, Argentina|2019|red|175||USPALLATA
+ Bodega Chacra|Pinot Noir 'Cincuenta y Cinco'|Patagonia, Argentina|2024|red|180||CHACRA
+ Bodega Chacra|Pinot Noir 'Treinta y Dos'|Patagonia, Argentina|2021|red|350||Treinta
+ Casas del Bosque|Pinot Noir 'Gran Reserva'|Casablanca Valley, Chile||red|70||BOSQUE
+ Casas del Bosque|Syrah 'Gran Reserva'|Casablanca Valley, Chile|2022|red|70||Bosque
+ Bodega Garzon|Pinot Noir 'Single Vineyard'|Maldonado, Uruguay|2022|red|101||GARZ
+ Viña Cobos|Cabernet Sauvignon 'Hobbs Estate'|Luján de Cuyo, Argentina|2022|red|260||Hobbs
+ El Enemigo|Cabernet Franc 'Gran Enemigo Agrelo'|Mendoza, Argentina|2019|red|290||Agrelo
+ Los Vascos|Cabernet Franc 'Cromas' Gran Reserva|Colchagua Valley, Chile|2020|red|72||VASCOS
+ Lapostolle|Cabernet Franc 'Cuvée Alexandre'|Colchagua Valley, Chile|2022|red|84||LAPOSTOLLE
+ Salton|Cabernet Franc 'Intenso'|Campanha, Brazil|2020|red|65||SALTON
+ Enzo Bianchi|Red Blend 'Gran Corte'|Mendoza, Argentina|2018|red|240||BIANCHI
+ Pascual Toso|Red Blend 'Finca Pedregal'|Mendoza, Argentina|2020|red|250||TOSO
+ J. Bouchon|País 'Viejo'|Maule Valley, Chile|2023|red|55||Viejo
+ Pedro Parra|Cinsault 'Hub'|Itata Valley, Chile|2023|red|120||Hub
+ Pedro Parra|Cinsault 'Trane'|Itata Valley, Chile|2023|red|140||Trane
+ Pedro Parra|Cinsault 'Newk'|Itata Valley, Chile|2021|red|170||Newk
+ Montes|Carménère 'Wings'|Colchagua Valley, Chile|2019|red|138||Wings
+ P.S. Garcia|Carignan 'La Cabentera'|Itata Valley, Chile|2023|red|121||Cabentera
+ Bodega Catena Zapata|Malbec 'Adrianna Fortuna Terrae'|Uco Valley, Argentina|2015|red|700||Fortuna`,
'Tavern on': `
- Alighieri|1990|395
- Aubert|2021|260
- Lioco|2022|108
- Ridge.*Zinfandel|2022|145
- Bergstr.m|2024|125
- Continuum|2018|650
- San Filippo|2017|275
- Maybach|2018|375
- Arnauld|2015|125
- Arista|2021|164
- Bevan|2016|450
- Lewis|2023|125
- Chappellet|2022|195
- Ninety Plus|2021|75
- One Point Five|2023|495
- Susana Balbo Signature|2023|90
- Moreux|2024|96
- Ruffino.*Lumina|2024|64
x Gilles Noblet|2023|68
x Saint-Georges|2019|75
x Scherrer|2016|65
- Diatom|2024|72
- Martin Woods|2021|125
- Belle Glos|2023|88
- Somers|2023|72
~ Perchance|2021|450 > year=2023
~ Heredia|2001|289 > year=2013
+ J.C. Somers Vintner|Pinot Noir 'Cuvée Crème'|Willamette Valley, Oregon|2025|red|76|19|Somers
+ Domaine Hubert Brochard|Sancerre (Sauvignon Blanc)|Loire Valley, France|2025|white|96|24|Brochard
+ Kongsgaard|Chardonnay|Napa Valley, California|2022|white|350||Kongsgaard
+ Shafer Vineyards|Chardonnay 'Red Shoulder Ranch'|Carneros, Napa Valley, California|2023|white|195||Shoulder
+ Evening Land Vineyards|Chardonnay 'Seven Springs Vineyard'|Eola-Amity Hills, Oregon|2022|white|99||Evening
+ Evening Land Vineyards|Chardonnay 'Summum'|Eola-Amity Hills, Oregon|2019|white|185||Summum
+ Littorai|Pinot Noir 'Les Larmes'|Anderson Valley, California|2023|red|210||Littorai
+ U.S. Grant|Pinot Noir 'Union Vineyard'|Santa Cruz Mountains, California|2013|red|225||Grant
+ U.S. Grant|Pinot Noir 'Union Vineyard'|Santa Cruz Mountains, California|2015|red|199||Grant
+ Dusky Goose|Pinot Noir|Dundee Hills, Oregon|2018|red|189||Dusky
+ Turley Wine Cellars|Zinfandel 'Dusi Vineyard'|Paso Robles, California|2023|red|145||Dusi
+ Arietta|Cabernet Sauvignon|Coombsville, Napa Valley, California|2012|red|275||Arietta
+ Dunn Vineyards|Cabernet Sauvignon|Howell Mountain, Napa Valley, California|2012|red|625||Dunn
+ Vineyard 29|Cabernet Sauvignon 'Cru'|Napa Valley, California|2021|red|185||Cru
+ Quintessa|Cabernet Sauvignon blend|Rutherford, Napa Valley, California|2019|red|775||Quintessa
+ Quintessa|Cabernet Sauvignon blend|Rutherford, Napa Valley, California|2023|red|750||Quintessa
+ Fantesca Estate|Cabernet Sauvignon 'All Great Things - Mercy'|Spring Mountain District, Napa Valley, California|2013|red|395||Mercy
+ Fantesca Estate|Cabernet Sauvignon 'All Great Things - Freedom' 1.5L|Napa Valley, California|2015|red|950||Freedom
+ Inglenook|Cabernet Sauvignon 'Rubicon' 1.5L|Rutherford, Napa Valley, California|2018|red|750||Rubicon
+ Jordan|Cabernet Sauvignon 1.5L|Alexander Valley, California|2012|red|695||Jordan
+ Domaine du Vieux Lazaret|Châteauneuf-du-Pape 'Cuvée Exceptionnelle' (Grenache blend) 1.5L|Rhône Valley, France|2017|red|389||Lazaret
+ Domaine du Vieux Lazaret|Châteauneuf-du-Pape 'Cuvée Exceptionnelle' (Grenache blend) 1.5L|Rhône Valley, France|2019|red|350||Lazaret
+ Marchesi di Barolo|Barolo 'Sarmassa' (Nebbiolo) 1.5L|Piedmont, Italy|2016|red|395||Sarmassa
+ Paolo Scavino|Barolo 'Bric dël Fiasc' (Nebbiolo) 1.5L|Piedmont, Italy|2020|red|450||Scavino
+ Conti Costanti|Brunello di Montalcino (Sangiovese) 1.5L|Tuscany, Italy|2018|red|495||Costanti
+ Delamotte|Blanc de Blancs Brut 375ml|Champagne, France||sparkling|99||Delamotte
+ Pierre Gimonnet & Fils|Blanc de Blancs Brut 1er Cru 375ml|Champagne, France||sparkling|93||Gimonnet
+ Louis Roederer|Cristal Brut|Champagne, France|2013|sparkling|650||Cristal
+ La Pousse d'Or|Volnay 1er Cru 'Les Caillerets' (Pinot Noir) 375ml|Burgundy, France|2018|red|120||Pousse
+ Château Ferrière|Margaux (Cabernet Sauvignon blend)|Bordeaux, France|2010|red|250||Ferri
+ Château Quintus|'Le Saint-Emilion de Quintus' (Merlot blend)|Saint-Émilion, Bordeaux, France|2021|red|105||Quintus
+ Oddero|Barolo (Nebbiolo)|Piedmont, Italy|2004|red|295||Oddero
+ Bodegas Hermanos Peciña|Rioja Gran Reserva 'Señorio de P. Peciña' (Tempranillo)|Rioja, Spain|2014|red|125||Peci
+ Viña Cobos|Malbec 'Vinculum'|Mendoza, Argentina|2018|red|145||Vinculum`,
'RL Rest': `
- Drouhin|2018|125
- Bergstr.m|2023|125
- Roman.e-Conti|2014|6750
- Roman.e-Conti|2022|1495
- Dujac|2023|375
- Rousseau|2019|2000
+ Domaine Armand Rousseau|Gevrey-Chambertin 'Clos du Château' Monopole (Pinot Noir)|Burgundy, France|2020|red|700||Monopole
+ Domaine Armand Rousseau|Gevrey-Chambertin 1er Cru 'Les Cazetiers' (Pinot Noir)|Burgundy, France|2020|red|1150||Cazetiers
+ Domaine Armand Rousseau|Gevrey-Chambertin 1er Cru 'Clos Saint-Jacques' (Pinot Noir)|Burgundy, France|2020|red|2250||Jacques
+ Domaine Armand Rousseau|Chambertin Grand Cru (Pinot Noir)|Burgundy, France|2019|red|3999||Rousseau
+ Domaine de la Romanée-Conti|Échézeaux Grand Cru (Pinot Noir)|Burgundy, France|2018|red|3299||Conti
+ Domaine de la Romanée-Conti|Échézeaux Grand Cru (Pinot Noir)|Burgundy, France|2022|red|2375||Conti
+ Domaine Dujac|Morey-Saint-Denis 1er Cru (Pinot Noir)|Burgundy, France|2023|red|645||Dujac
+ Lignier-Michelot|Morey-Saint-Denis 1er Cru 'Aux Cheseaux' (Pinot Noir)|Burgundy, France|2019|red|275||Cheseaux
+ Mayacamas|Cabernet Sauvignon|Mount Veeder, Napa Valley, California|2019|red|350||Mayacamas
+ Dominus Estate|Cabernet Sauvignon blend|Yountville, Napa Valley, California|2019|red|695||Dominus
+ Krug|Grande Cuvée 172nd Edition Brut|Champagne, France||sparkling|375||Krug
+ Louis Roederer|Cristal Brut|Champagne, France|2015|sparkling|495||Cristal
+ Chateau Chantal|Ice Wine|Traverse City, Michigan|2023|dessert|140|33|Chantal`,
Gibson: `
- Colgin|2021|1500
- Nickel|2021|630
- Realm|2019|945
~ Leflaive|2022|175 > year=2023;varietal=Mâcon-Verzé (Chardonnay)
~ Leflaive|2022|875 > year=2023;varietal=Puligny-Montrachet 1er Cru 'Clavoillon' (Chardonnay)
+ Colgin|Cabernet Sauvignon 'Tychson Hill'|St. Helena, Napa Valley, California|2021|red|1200||Tychson
+ Colgin|Cabernet Sauvignon blend 'Jubilation'|Napa Valley, California|2021|red|600||Jubilation
+ Realm Cellars|Cabernet Sauvignon 'Beckstoffer Bourn Vineyard'|St. Helena, Napa Valley, California|2019|red|640||Bourn
+ Quintessa|Cabernet Sauvignon blend|Rutherford, Napa Valley, California|2022|red|551||Quintessa
+ Bond|Cabernet Sauvignon 'St. Eden'|Oakville, Napa Valley, California|2017|red|1450||Eden
~ Schrader|2023|1100 > varietal=Cabernet Sauvignon 'TKS' To Kalon Vineyard
~ Francia|2021|1200 > size=1.5L
~ Ceretta|2021|1200 > size=1.5L
~ Reflet D'Antan||1650 > size=1.5L
~ r.che et Fils / Brut R.serve||460 > size=1.5L
x Roman.e-Conti|2016|6996
+! Schrader|Cabernet Sauvignon 'Heritage Clone' To Kalon Vineyard|Oakville, Napa Valley, California|2023|red|1100||Heritage
+! Schrader|Cabernet Sauvignon 'Wappo Hill' To Kalon Vineyard|Oakville, Napa Valley, California|2023|red|1100||Wappo
+ Schrader|Cabernet Sauvignon 'Monastery Block' To Kalon Vineyard|Oakville, Napa Valley, California|2022|red|816||Monastery
+ Schrader|Cabernet Sauvignon 'Colesworthy' Beckstoffer Las Piedras 1.5L|Napa Valley, California|2015|red|1400||Colesworthy
+ Schrader|Cabernet Sauvignon 'Old Sparky' Beckstoffer To Kalon 1.5L|Oakville, Napa Valley, California|2023|red|2370||Sparky
+ Faust|Cabernet Sauvignon 1.5L|Napa Valley, California|2021|red|280||Faust
+ Groth|Cabernet Sauvignon 'Reserve' 1.5L|Napa Valley, California|2017|red|828||Groth
+ Sea Smoke|Pinot Noir 'Southing' 1.5L|Sta. Rita Hills, California|2023|red|475||Southing
+ Jordan|Cabernet Sauvignon 18L|Alexander Valley, California|2013|red|7018||Jordan
+ Aldo Conterno|Barolo 'Romirasco' (Nebbiolo) 1.5L|Piedmont, Italy|2017|red|1000||Romirasco
+ La Spinetta|Barbaresco 'Starderi' (Nebbiolo) 1.5L|Piedmont, Italy|2005|red|1030||Starderi
+ Stella di Campalto|Brunello di Montalcino 'Aria' (Sangiovese)|Tuscany, Italy|2018|red|1062||Aria
+ Bonin|Meursault 'La Rencontre' (Chardonnay)|Burgundy, France|2022|white|595||Bonin
+ F.X. Pichler|Riesling 'Loibner Ried Loibenberg'|Wachau, Austria|2022|white|180||Loibenberg
+ Benjamin Leroux|Volnay 1er Cru 'Clos de la Cave des Ducs' (Pinot Noir)|Burgundy, France|2020|red|250||Leroux
+ Jean et Sébastien Dauvissat|Chablis 1er Cru 'Vaillons' (Chardonnay)|Burgundy, France|2023|white|240||Dauvissat
+! Giacomo Conterno|Barolo 'Francia' (Nebbiolo)|Piedmont, Italy|2021|red|600||Francia
+ Gaja|Barbaresco (Nebbiolo)|Piedmont, Italy|2021|red|799||Gaja
+ Gaja|'Sito Moresco' (Nebbiolo/Barbera)|Piedmont, Italy|2022|red|179||Moresco
+ Marqués de Murrieta|Rioja 'Dalmau' (Tempranillo)|Rioja, Spain|2019|red|605||DALMAU
+ Lingua Franca|Pinot Noir 'The Plow'|Willamette Valley, Oregon|2023|red|155||PLOW
+ Smith-Madrone|Cabernet Sauvignon 'Cook's Flat' Reserve|Spring Mountain District, Napa Valley, California|2013|red|460||SMITH
+ Tenuta dell'Ornellaia|Bolgheri Superiore 'Ornellaia' (Cabernet Sauvignon blend)|Tuscany, Italy|2023|red|650||Ornellaia
+ Tenuta San Guido|Bolgheri 'Sassicaia' (Cabernet Sauvignon blend)|Tuscany, Italy|2023|red|645||Sassicaia
+ Tenuta dell'Ornellaia|'Masseto' (Merlot)|Tuscany, Italy|2001|red|2020||Masseto
+ Tenuta dell'Ornellaia|'Masseto' (Merlot)|Tuscany, Italy|2022|red|1400||Masseto
+ Pasqua|'Hey French!' White Blend|Veneto, Italy||white|108||HEY
+ Krug|Grande Cuvée 171st Edition Brut|Champagne, France||sparkling|0|75|Krug`,
Perilla: `
+ Azelia|Barolo Riserva 'Bricco Voghera' (Nebbiolo)|Piedmont, Italy|2014|red|385||Azelia
+ Peay Vineyards|Pinot Noir|West Sonoma Coast, California|2023|red|120||Peay
+ Peay Vineyards|Pinot Noir 'Pomarium'|West Sonoma Coast, California|2023|red|185||Pomarium
+ Peay Vineyards|Pinot Noir 'Scallop Shelf'|West Sonoma Coast, California|2022|red|190||Scallop
+ RAEN|Pinot Noir 'Royal St. Robert'|Sonoma Coast, California|2023|red|175||RAEN
+ Joseph Cattin|Crémant d'Alsace Brut|Alsace, France|NV|sparkling|0|16|Cattin
+ Gaston Chiquet|Brut 'Tradition' 1er Cru|Champagne, France|NV|sparkling|140||Chiquet
+ Krug|Grande Cuvée 172ème Édition Brut|Champagne, France|NV|sparkling|350||Krug
+ Laetitia|Brut Rosé|Arroyo Grande Valley, California|NV|sparkling|100||Laetitia
+ Denis Meunier|Vouvray 'Expression de Silex' (Chenin Blanc)|Loire Valley, France|2025|white|65||Meunier
+ Pauline Pabiot|Pouilly-Fumé 'Le Coteau' (Sauvignon Blanc)|Loire Valley, France|2024|white|95||Pabiot
+ Commanderie de la Bargemone|Rosé|Coteaux d'Aix-en-Provence, France|2025|rosé|70||Bargemone
+ Lapostolle|Cabernet Sauvignon 'Cuvée Alexandre'|Apalta, Chile|2024|red|90||Lapostolle`,
Porcell: `
- Querci|2022|130
- Buehler||60
+ Fanti|Brunello di Montalcino (Sangiovese)|Tuscany, Italy|2021|red|149||fanti`,
Siena: `
~ Lanson||144 > glassPrice=34
~ Ferrari||96 > glassPrice=22
~ Perrier Jouet.*Blanc de Blancs||199 > glassPrice=44
~ Vincent Leflaive||162 > producer=Valentin Leflaive;price=155;glassPrice=36
~ Collet||148 > glassPrice=35
+ Drappier|Champagne Brut 'Rosé de Saignée' (Pinot Noir)|Aube, Champagne, France|NV|sparkling|135|28|France 28
+ Gaston Chiquet|Champagne Blanc de Blancs (Chardonnay)|Champagne, France|NV|sparkling|140|33|France 33
+ Henriot|Champagne 'Brut Souverain'|Reims, Champagne, France|NV|sparkling|120|26|France 26
+ Thienot|Champagne Brut|Reims, Champagne, France|NV|sparkling|118|24|France 24`,
Terrace: `
~ The Prisoner.*Red Blend||0 > glassPrice=37;price=140
~ Sea Sun||0 > price=56
~ Il Poggione||0 > price=76
~ Quattro||0 > glassPrice=39;price=148
~ Firesteed||0 > glassPrice=17;price=60
~ Bertrand.*Brut||0 > price=68
~ Bertrand.*Rosé||0 > price=76
~ Clicquot.*Rosé||0 > price=176
~ Clicquot.*Brut NV||0 > glassPrice=42;price=160
~ Davis Bynum||0 > glassPrice=21;price=76
~ Telmont||0 > price=200
~ Pascal Jolivet||0 > price=76
~ Murrieta||0 > glassPrice=25;price=92
~ Perrier.*Rosé Brut||0 > price=185
- Jou.t / Brut NV$||0
~ Jou.t / Grand Brut||180 > glassPrice=46
~ Billecart.*Ros. R||420 > price=300;glassPrice=75
~ Krug||900 > price=596
~ Mumm||0 > glassPrice=21;price=76
~ EnRoute||0 > price=104
~ Conundrum||0 > price=60
~ Wairau||0 > glassPrice=16;price=56
~ Unshackled||0 > glassPrice=26;price=96
~ Hampton Water||0 > glassPrice=18;price=64
~ Trefethen||0 > price=105
~ Orin Swift||0 > glassPrice=23;price=92
~ Lanson||0 > price=185
~ Northstar||0 > glassPrice=21;price=76
~ RouteStock||0 > glassPrice=26;price=95
~ Jordan.*Chardonnay||0 > glassPrice=21;price=76
~ Jordan.*Cabernet||150 > glassPrice=35;price=140
~ Roederer.*Collection||0 > glassPrice=39;price=148
~ Dom P.*Brut||0 > price=525
~ Trump / Blanc de Blanc|2016|80 > glassPrice=21
~ Favorite Neighbor.*Cabernet||0 > glassPrice=24;price=94
~ Favorite Neighbor.*Chardonnay||0 > glassPrice=23;price=80
~ Rombauer||0 > glassPrice=22;price=78
~ Syltbar||0 > price=68
~ Terlato||0 > glassPrice=17;price=60
~ Trump / Meritage||0 > price=68
~ Trump / Cabernet||0 > price=68
~ Whispering||0 > price=68
~ Avissi||0 > price=60
~ Sarica||64 > glassPrice=18
~ Piper.*1785||90 > price=79
~ Crama.*Migala||120 > glassPrice=21;price=76
+ Opus One|Cabernet Sauvignon|Napa Valley, California|2021|red|1000||Opus
+ Ridge Vineyards|Cabernet Sauvignon 'Monte Bello'|Santa Cruz Mountains, California|1984|red|1250||1984
+ Moët & Chandon|Impérial Brut|Champagne, France||sparkling|140|36|Brut, France
+ Moët & Chandon|Nectar Impérial Rosé|Champagne, France||sparkling|325||Nectar
+ Hampton Water|Bubbly Rosé|France||sparkling|76|21|Bubbly
+! Trump|Sauvignon Blanc|Monticello, Virginia||white|68|18|Trump Sauvignon
+! Trump|Chardonnay|Monticello, Virginia||white|68|18|Trump Ch
+! Pascal Jolivet|Sancerre (Sauvignon Blanc)|Loire Valley, France||white|76|22|Sancerre
+ Barone Fini|Pinot Grigio|Trentino-Alto Adige, Italy||white|60|16|Fini
+ Domaine Laroche|Chablis (Chardonnay)|Burgundy, France||white|80|20|Laroche
+ Sonoma-Cutrer|Rosé|Sonoma County, California||rosé|72|21|Cutrer
+ Sainte Marguerite|Rosé|Côtes de Provence, France||rosé|80|22|Marguerite
+ Miraval|Rosé|Côtes de Provence, France||rosé|90|25|Miraval
+ Hartford Court|Pinot Noir|Russian River Valley, California||red|95|25|Hartford
+ Antinori|Chianti Classico 'Pèppoli' (Sangiovese)|Tuscany, Italy||red|64|16|Peppoli
+ Ruinart|Blanc de Blancs|Champagne, France||sparkling|325||Ruinart, Blanc
+ Ruinart|Rosé|Champagne, France||sparkling|350||Ruinart, Rose
+ Trump|Presidential Reserve Sparkling|Monticello, Virginia||sparkling|447||Presidential
+ Billecart-Salmon|Grand Cru Extra Brut 'USA 250'|Champagne, France||sparkling|450||USA 250`,
};
