// Where wine regions sit: country > region > area > village. Used only to
// group search filters; saved wines keep the menu's own region text.
// "Name = other spellings". Areas not listed here still appear in search,
// under the closest listed place the menu prints beside them.
module.exports = `
United States = usa, us, u.s.a., united states of america
  California = calif, ca
    Napa Valley = napa, napa county
      Oakville
      Rutherford
      St. Helena = saint helena
      Yountville
      Calistoga
      Stags Leap District = stags leap, stag's leap district, stag's leap, stags' leap district
      Howell Mountain
      Coombsville
      Diamond Mountain District = diamond mountain
      Spring Mountain District = spring mountain
      Mount Veeder
      Atlas Peak
      Oak Knoll District = oak knoll, oak knoll district of napa valley
      Chiles Valley
      Pritchard Hill
    Sonoma County = sonoma
      Russian River Valley = russian river
      Alexander Valley
      Dry Creek Valley = dry creek
      Knights Valley
      Sonoma Coast
      West Sonoma Coast
      Sonoma Mountain
      Sonoma Valley
      Moon Mountain District = moon mountain
      Bennett Valley
      Fort Ross-Seaview = fort ross
      Green Valley = green valley of russian river valley
      Chalk Hill
      Petaluma Gap
      Rockpile
      Cloverdale
    Carneros = los carneros
    Mendocino County = mendocino
      Anderson Valley
      Mendocino Ridge
      Redwood Valley
      Potter Valley
      Yorkville Highlands
    North Coast
    Lake County
      Red Hills
    Paso Robles
      Willow Creek District = willow creek
      Adelaida District = adelaida
      Templeton Gap
    San Luis Obispo County = san luis obispo, slo coast, s.l.o. coast, san luis obispo coast
      Edna Valley
      Arroyo Grande Valley = arroyo grande
    Santa Barbara County = santa barbara
      Santa Rita Hills
      Santa Maria Valley
      Santa Ynez Valley = santa ynez
      Ballard Canyon
      Happy Canyon = happy canyon of santa barbara
      Los Olivos District = los olivos
      Los Alamos
    Monterey County = monterey
      Santa Lucia Highlands
      Arroyo Seco
      Chalone
      Carmel Valley
    San Benito County = san benito
      Mount Harlan
      Cienega Valley
      Lime Kiln Valley
    Santa Cruz Mountains = santa cruz
    Central Coast
    Livermore Valley = livermore
    Lodi
      Clements Hills
      Mokelumne River
    Clarksburg
    Contra Costa County = contra costa
    Sierra Foothills
      Amador County = amador
      El Dorado = el dorado county
      Shenandoah Valley
      Fiddletown
      North Yuba
      Calaveras County
    Temecula Valley = temecula
    Malibu
    Suisun Valley
    Cucamonga Valley
    Central Valley
  Oregon
    Willamette Valley = willamette
      Dundee Hills
      Eola-Amity Hills
      Yamhill-Carlton = yamhill-carlton district
      Chehalem Mountains
      Ribbon Ridge
      McMinnville
      Laurelwood District
      Van Duzer Corridor
    Umpqua Valley
    Rogue Valley
    Applegate Valley
  Washington = washington state
    Columbia Valley
    Walla Walla Valley = walla walla
    Red Mountain
    Yakima Valley = yakima
    Horse Heaven Hills
    Wahluke Slope
    Ancient Lakes
  Columbia Gorge = hood river
  New York = new york state
    Finger Lakes
      Seneca Lake
      Cayuga Lake
    Long Island
      North Fork = north fork of long island
  Michigan
    Leelanau Peninsula
    Lake Michigan Shore
    Old Mission Peninsula
  Virginia
  Texas
    Texas Hill Country = hill country
  Illinois
  New Mexico
  Idaho
  Arizona
  Vermont
  Wisconsin
  Maryland
France
  Burgundy = bourgogne
    Chablis = petit chablis
    Côte de Nuits
      Gevrey-Chambertin = charmes-chambertin, chambertin, clos de bèze, mazis-chambertin, latricières-chambertin, ruchottes-chambertin
      Morey-Saint-Denis = clos de la roche, clos saint-denis, clos de tart, bonnes-mares, morey-st-denis, morey st. denis
      Chambolle-Musigny
      Vougeot = clos de vougeot, clos vougeot
      Vosne-Romanée = échezeaux, grands-échezeaux, richebourg, la tâche, romanée-saint-vivant, romanée-conti
      Nuits-Saint-Georges = nuits-st-georges, nuits st. georges
      Fixin
      Marsannay
    Côte de Beaune
      Beaune
      Pommard
      Volnay
      Meursault
      Puligny-Montrachet
      Montrachet = bâtard-montrachet, chevalier-montrachet, le montrachet
      Chassagne-Montrachet
      Saint-Aubin = st. aubin
      Savigny-lès-Beaune
      Aloxe-Corton
      Pernand-Vergelesses
      Corton = corton-charlemagne
      Auxey-Duresses
      Santenay
      Saint-Romain
      Monthélie
      Chorey-lès-Beaune
    Côte Chalonnaise
      Mercurey
      Givry
      Rully
      Montagny
      Bouzeron
    Mâconnais = mâcon, mâcon-villages, mâcon-verzé
      Pouilly-Fuissé
      Saint-Véran
      Viré-Clessé
    Hautes-Côtes de Nuits
    Hautes-Côtes de Beaune
    Côte d'Or
  Bordeaux
    Médoc = haut-médoc
      Pauillac
      Margaux
      Saint-Julien = st. julien
      Saint-Estèphe = st. estèphe
      Moulis = moulis-en-médoc
      Listrac = listrac-médoc
    Pessac-Léognan
    Graves
    Sauternes
      Barsac
    Saint-Émilion = st. émilion, saint-émilion grand cru, st. émilion grand cru
    Pomerol
    Lalande-de-Pomerol
    Fronsac = canon-fronsac
    Entre-Deux-Mers
    Côtes de Bordeaux = blaye, castillon, castillon côtes de bordeaux
    Bordeaux Supérieur
    Right Bank
    Left Bank
  Champagne
    Côte des Blancs
    Montagne de Reims
    Vallée de la Marne
    Côte des Bar = aube
    Reims
    Épernay
    Aÿ = ay, aÿ-champagne
    Ambonnay
    Bouzy
    Mareuil-sur-Aÿ
    Le Mesnil-sur-Oger = mesnil-sur-oger
    Cumières
    Avize
    Cramant
    Verzenay
  Rhône Valley = rhône, rhone, vallée du rhône
    Northern Rhône = collines rhodaniennes
      Côte-Rôtie
      Hermitage
      Crozes-Hermitage
      Cornas
      Saint-Joseph = st. joseph
      Condrieu
      Saint-Péray = st. péray
    Southern Rhône
      Châteauneuf-du-Pape
      Gigondas
      Vacqueyras
      Côtes du Rhône
      Côtes du Rhône Villages
      Cairanne
      Rasteau
      Tavel
      Lirac
      Ventoux
      Luberon
    Ardèche
    Vaucluse
  Loire Valley = loire river valley, loire, val de loire
    Sancerre = chavignol
    Pouilly-Fumé
    Menetou-Salon
    Quincy
    Vouvray
    Montlouis = montlouis-sur-loire
    Chinon
    Bourgueil = saint-nicolas-de-bourgueil
    Saumur
    Saumur-Champigny
    Anjou
    Savennières
    Touraine
    Muscadet = muscadet sèvre et maine
    Cheverny
  Beaujolais = beaujolais-villages
    Morgon
    Fleurie
    Moulin-à-Vent
    Brouilly
    Côte de Brouilly
    Chiroubles
    Juliénas
    Chénas
    Régnié
    Saint-Amour
  Alsace
  Jura
    Arbois
    Côtes du Jura
    L'Étoile
  Savoie = savoy
  Bugey
  Provence
    Bandol
    Côtes de Provence
    Cassis
    Coteaux d'Aix-en-Provence
    Les Baux-de-Provence
    Palette
  Languedoc-Roussillon = languedoc, roussillon, pays d'oc
    Pic Saint-Loup
    Corbières
    Minervois
    Faugères
    Saint-Chinian
    Limoux
    Terrasses du Larzac
    Picpoul de Pinet
    Banyuls
    Maury
    Collioure
    Côtes Catalanes
    Côtes du Roussillon
    Fitou
  South West France = southwest france, sud-ouest, southwest, south west
    Cahors
    Madiran
    Jurançon
    Bergerac
    Gaillac
    Irouléguy
    Monbazillac
    Côtes de Gascogne = gascony
  Corsica = corse
  Auvergne
  Lorraine
  Vin de France
Italy = italia
  Tuscany = toscana
    Chianti Classico
    Chianti
    Montalcino = brunello di montalcino
    Montepulciano = vino nobile di montepulciano
    Bolgheri
    Maremma
    Morellino di Scansano
    Carmignano
    San Gimignano
    Suvereto
    Cortona
    Val d'Orcia
    Lucca
  Piedmont = piemonte
    Langhe
    Barolo = la morra, serralunga d'alba, castiglione falletto, monforte d'alba
    Barbaresco = treiso, neive
    Alba = barbera d'alba, dolcetto d'alba
    Asti = barbera d'asti, moscato d'asti
    Roero
    Monferrato
    Gavi
    Alto Piemonte
      Gattinara
      Ghemme
      Boca
      Lessona
      Carema
    Nizza
    Dogliani
    Colli Tortonesi
  Veneto
    Valpolicella = valpolicella classico
    Amarone della Valpolicella = amarone
    Soave
    Prosecco = treviso, conegliano valdobbiadene, valdobbiadene, valdobbiadene prosecco superiore
    Bardolino
    Colli Euganei
    Verona
  Lombardy = lombardia
    Franciacorta
    Valtellina
    Lugana
    Oltrepò Pavese
  Trentino-Alto Adige = trentino alto-adige
    Alto Adige = südtirol, alto-adige
    Trentino = trento
  Friuli-Venezia Giulia = venezia giulia, friuli, friuli venezia-giulia
    Collio
    Colli Orientali del Friuli = friuli colli orientali, colli orientali
    Carso
    Isonzo
    Grave del Friuli = friuli grave
  Emilia-Romagna = emilia romagna, romagna
    Lambrusco di Sorbara
  Liguria
    Cinque Terre
    Colli di Luni
  Marche = le marche
    Verdicchio dei Castelli di Jesi = castelli di jesi
    Conero = rosso conero
  Umbria
    Montefalco
    Orvieto
  Lazio
  Abruzzo
    Montepulciano d'Abruzzo
  Molise
  Campania
    Irpinia
    Taurasi
    Fiano di Avellino
    Greco di Tufo
    Campi Flegrei
    Vesuvio
    Amalfi Coast = costa d'amalfi
  Puglia = apulia
    Salento
    Manduria = primitivo di manduria
    Castel del Monte
  Basilicata
    Vulture = aglianico del vulture
  Calabria
    Cirò
  Sicily = sicilia, terre siciliane
    Etna = mount etna, etna rosso, etna bianco
    Vittoria = cerasuolo di vittoria
    Pantelleria
    Marsala
    Menfi
  Sardinia = sardegna
    Gallura
  Valle d'Aosta = aosta valley
  Delle Venezie = venezie, tre venezie
Spain = españa
  Rioja = la rioja
    Rioja Alta
    Rioja Alavesa
    Rioja Oriental
  Castilla y León = castilla y leon
    Ribera del Duero
    Toro
    Rueda
    Bierzo
    Sierra de Gredos = gredos
    Arribes
    Cigales
  Catalonia = cataluña, catalunya
    Priorat
    Montsant
    Penedès = alt penedès
    Cava
    Terra Alta
    Empordà
    Conca de Barberà
    Costers del Segre
    Corpinnat
    Conca del Riu Anoia
  Galicia
    Rías Baixas
    Ribeira Sacra
    Valdeorras
    Ribeiro
    Monterrei
  Basque Country = país vasco
    Getariako Txakolina = txakolina, getaria
    Bizkaiko Txakolina
  Navarra
  Aragón
    Campo de Borja
    Calatayud
    Cariñena
    Somontano
  Andalusia = andalucía
    Jerez = sherry, jerez-xérès-sherry
    Sanlúcar de Barrameda = manzanilla
    Montilla-Moriles
    Málaga
    Sierras de Málaga
  Valencia
    Utiel-Requena
    Alicante
  Murcia
    Jumilla
    Yecla
  Castilla-La Mancha = la mancha
    Almansa
    Manchuela
  Madrid = vinos de madrid
  Balearic Islands = mallorca
  Canary Islands = islas canarias
    Tenerife
    Lanzarote
    Valle de la Orotava
Portugal
  Douro
    Porto = port
  Dão
  Bairrada
  Alentejo
  Vinho Verde
  Lisboa = lisbon
  Setúbal = península de setúbal
  Madeira
  Azores
Germany = deutschland
  Mosel = mosel-saar-ruwer
    Saar
    Ruwer
  Rheingau
  Rheinhessen
  Pfalz
  Nahe
  Baden
  Franken
  Württemberg
  Ahr
Austria = österreich
  Niederösterreich = lower austria
    Wachau
    Kamptal
    Kremstal
    Wagram
    Weinviertel
    Traisental
    Carnuntum
    Thermenregion
  Burgenland
    Neusiedlersee
    Leithaberg
    Mittelburgenland
  Styria = steiermark
    Südsteiermark
  Vienna = wien
Argentina
  Mendoza
    Uco Valley = valle de uco
      Gualtallary
      Paraje Altamira = altamira
      Tupungato
      San Carlos
    Luján de Cuyo
      Agrelo
    Maipú
  Salta
    Cafayate = calchaquí valley, valle calchaquí
  Patagonia
    Río Negro
    Neuquén
  San Juan
Chile
  Maipo Valley = maipo, valle del maipo
    Puente Alto
  Colchagua Valley = colchagua
    Apalta
  Casablanca Valley = casablanca
  Cachapoal Valley
    Peumo
  Aconcagua Valley = aconcagua
  San Antonio Valley
    Leyda Valley
  Itata Valley = itata
  Bío Bío Valley = bio-bio, biobío, bio bio
  Maule Valley = maule
  Curicó Valley
  Limarí Valley
  Rapel Valley
  Central Valley Chile = valle central
Uruguay
  Canelones
  Maldonado
Brazil
Mexico
  Valle de Guadalupe
  Baja California
Australia
  South Australia
    Barossa Valley = barossa
    Eden Valley
    McLaren Vale
    Clare Valley
    Adelaide Hills
    Coonawarra
    Langhorne Creek
  Victoria
    Yarra Valley
    Mornington Peninsula
    Heathcote
    Rutherglen
    Geelong
  Western Australia
    Margaret River
    Frankland River
  New South Wales
    Hunter Valley
  Tasmania
  South Eastern Australia = southeast australia, south east australia
New Zealand
  Marlborough
    Awatere Valley
    Wairau Valley
  Central Otago
  Hawke's Bay
  Martinborough = wairarapa
  Waipara
South Africa
  Western Cape
    Stellenbosch
    Swartland
    Franschhoek
    Paarl
    Walker Bay
    Hemel-en-Aarde
    Constantia
    Elgin
    Robertson
    Cederberg
  Coastal Region
Greece
  Santorini
  Peloponnese
    Nemea
    Mantinia
  Macedonia
    Naoussa
    Amyndeon = florina
    Epanomi
    Drama
    Halkidiki
  Crete
  Attica = attiki
  Cephalonia = kefalonia
  Cyclades
    Paros
  Thessaly
  Samos
Georgia
  Kakheti
  Imereti
  Kartli
Lebanon
  Bekaa Valley = bekaa
Israel
  Galilee = upper galilee
  Golan Heights
  Judean Hills
  Negev
Hungary
  Tokaj = tokaji
  Eger
  Villány
  Somló
Slovenia
  Goriška Brda = brda
  Štajerska
  Vipava Valley = vipava
Croatia
  Istria
  Dalmatia
    Pelješac
    Korčula
Turkey = türkiye, turkiye
Cyprus
Romania
Bulgaria
Serbia
Slovakia
Czech Republic = moravia
Moldova
Armenia
Switzerland
  Valais
  Vaud
England
  Sussex
Luxembourg
Japan
China
India
Canada
  British Columbia
    Okanagan Valley
  Ontario
    Niagara Peninsula
Morocco
Syria
Peru
Bolivia
Palestine
Bosnia and Herzegovina = bosnia & herzegovina, bosnia
`;
