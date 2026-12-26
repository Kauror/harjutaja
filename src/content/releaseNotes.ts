// What changed in each release, newest first. Shown on /uuendused, reached from
// the version under the home page.
//
// The app version is the calendar date of the last commit (scripts/app-version.mjs),
// so a release is a day. EVERY change that reaches main must add or extend the
// entry for its day here, in plain Estonian for the family, one line per change.
// src/lib/releaseNotes.test.ts fails when the newest commit is newer than the
// newest entry.

export type ReleaseNote = {
  // The app version this entry describes: 'YYYY.MM.DD'.
  version: string;
  changes: string[];
};

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '2026.12.26',
    changes: [
      'Vanemaala: Halda ja Seaded on seest sama lihtsad kui Täna leht. Pikad jaotised on lühemad: loodusõpetuse iga õppetükk on üks rida, mille saab avada, ja auhindade teemad on eraldi ridadel.',
      'Vanemaala: Halda all on nüüd kolm lehte: Tegevused, Pood ja Õppimine. Õppimine ühendab õppesisu ja harjutused, ülal on ained ja mängud, all harjutuste nimekiri. Punktide ja Nuputamise lülitid on ka seal.',
      'Vanemaala: Seadetes on kõik tähtede ja auhindade reeglid ühes kohas, „Tähed ja auhinnad“.',
      'Vanemaala: poe all on laste ostud nüüd kinnine rida, kus on näha viimane ost. Kogu nimekirja saab avada.',
      'Vanemaala: igal pool on samad lülitid, nupud ja pealkirjad. Pikemad selgitused avanevad vajutusest „Kuidas see töötab?“.',
      'Pood: kui laps ostab midagi (näiteks ekraaniaega), saavad vanemad telefoni teate ja kinnitavad ostu või lükkavad selle tagasi. Tagasi lükatud ostu tähed saab laps kohe tagasi.',
      'Vanemate teated: iga kinnitust vajav tegevus ja ost tuleb eraldi teatena. Teate puudutamine avab kohe selle, millele on vaja vastata.',
      'Vanemate avaleht: „Vajab sinu otsust“ uueneb ise, kui laps midagi saadab. Uus on ka teade harjutusest, mille tähed ootavad vanema otsust.'
    ]
  },
  {
    version: '2026.12.25',
    changes: [
      'Punktid: animatsioone on nüüd palju vähem. Tavaline käik paneb lihtsalt täpi või risti maha, ilma välgatuse ja sisselennuta. Vigurid (elustuv kujund, välk, südamelöök, kroon, väikese saagi joonistus, vaikse laua liikumine) jagavad ühte pikka pausi, nii et midagi juhtub umbes kord paarikümne käigu peale. Viie ja enama täpi püüdmine saab oma joonistuse alati.',
      'Punktid: viimase käigu valge märk ei vilgu enam kiiresti, vaid hingab aeglaselt ja vaikselt; ekraanilt väljas oleva käigu nool vilgub kolm korda ja jääb siis seisma.',
      'Parandus: Janne prinditaval töölehel ei muutu Arvutusmängu liitmised ja lahutamised enam jagamisteks.',
      'Parandus: „Minu aasta“ loeb Korrutusmängu ja Arvutusmängu selgeks saadud tehted eraldi.',
      'Parandus: kui harjutus avatakse kohe pärast sisselogimist, ei ütle see enam, et on peatatud, vaid ootab hetke ja algab ise.',
      'Punktid: pärast „Vaata lauda“ saab mängu kokkuvõtte uuesti avada. Seal on ka uus mäng ja kordus.',
      'Punktid: kui keegi astub ise vastase lõksu, on püüdmise pilt õiget värvi ja juhtima minejale tuleb kroon.',
      'Punktid: ruudustiku animatsioonid tekivad nüüd viimase täpi ümber igas suunas.',
      'Punktid: kui võitja jäi vastase alla andmisel punktidega taha, on see statistikas selgelt kirjas.',
      'Vale aadressi korral tuleb eestikeelne leht, kust saab avalehele. Vale pere parooli teade ütleb nüüd „Vale parool“.',
      'Punktid: kui laual pole pool minutit midagi juhtunud, teeb ruudustik vahel midagi iseenesest (harva, enamasti on laud vaikne): mõni ruut pilgutab, valguslaine veereb üle laua, ruutudest madu roomab mööda, pliiats mängib tühjas nurgas trips-traps-trulli või viirutab paar ruutu, ruudud sädelevad. Püütud täpp võib silma lahti teha või kummituse lahti lasta.',
      'Punktid: mängu lõpukaart, teated ja nupud on jälle tavalises, hästi loetavas kirjas. Käekiri jäi ainult laual lendavale „+N“-ile.',
      'Punktid: viie täpi rea vingerdus ja vastase täpi sisselend näitavad ristiga mängijal nüüd riste, mitte ringe.',
      'Punktid: kümne ja enama täpi püüdmisel laotakse saagi kohale hetkeks ruutudest pealuu, enne kui joonistatud pealuu paika jääb.',
      'Tume režiim: kogu Harjutajat saab nüüd vaadata tumedalt. Päikese ja kuu lüliti on avalehel all, Kaspari ja Janne lehel üleval paremal ning vanemaalas. Valik jääb selles seadmes meelde.',
      'Vanemate avaleht on palju lühem. Kaspari ja Janne kaardil on nüüd ainult see, mis on täna tehtud: hommikul on nimekiri tühi ja kasvab päeva jooksul. Tahvelarvutis ja arvutis on kaardid kõrvuti.',
      'Vanemate avaleht: Kaardimäng ja Punktid on kumbki ühel real väikeste nuppudega, Punktid laste kaartide kohal ja Kaardimäng all. „Minu aasta“ on nimekirjas kinnine rida, mille saab avada.',
      'Sisselogimine: nii pere parooli kui ka vanemaala juures on linnuke „Jäta mind meelde“. Kui selle märgid, ei küsi see seade parooli pool aastat. Lapsele seotud telefonis vanemaala linnukest ei ole.',
      'Sisselogimine: telefon ja arvuti oskavad nüüd mõlemad paroolid eraldi salvestada ja ise ette pakkuda.',
      'Punktid: viimasena pandud rist on nüüd lihtsalt rist, valge äärega. Enne jäi selle peale ka väike ring.',
      'Punktid: magava vastase täpi kohal tõusevad z-tähed nüüd seni, kuni ta käigu teeb (enne kadusid need mõne sekundi pärast). Tähed on magaja enda värvi.',
      'Punktid: seis mängu ülaservas on jälle tavalises kirjas, et see oleks hästi loetav. Käekiri jäi laua efektidele ja teadetele.',
      'Punktid: esileht on uus ja lihtsam. Üleval on nimed: puuduta, kellega tahad mängida. Kui teil on mäng pooleli, näed selle lauda ja seisu ning saad kohe edasi mängida. Kui mängu pole, saad seal uue alustada.',
      'Punktid: võidud, omavahelised seisud ja lõpetatud mängud on nüüd omaette lehel „Statistika“. Selle avab tulpade märk üleval paremal.',
      'Punktid: igaüks saab ise valida, kas mäng tohib talle teavitusi saata. Kui lüliti on väljas, ei tule Punktidest ühtki teadet, aga muud Harjutaja teated tulevad edasi.',
      'Punktid: kui sul on mäng parajasti lahti, ei tule selle mängu kohta enam teavitust. Kui panid mängu just kinni, tuleb teade umbes 20 sekundi pärast.',
      'Punktid: oma täpi seaded on samal lehel mängude all. Värv on üks täpp: puuduta seda ja vali uus. Kuju, puudutuste arv ja teavitused on igaüks ühel real.',
      'Punktid: püüdmise efekt sõltub nüüd saagi suurusest. Üks täpp: pliiats tõmbab ringi. 2–4 täppi: lööklaine. 5–9: sädemed, laud väriseb ja „+N“ lendab seisu. 10–14: ilutulestik. 15 ja rohkem: veel suurem ilutulestik. Väikestel püüdmistel on kolm eri välimust.',
      'Punktid: laud elab. Täpp potsatab paberile, vastase täpp lendab kohale komeedina, täpid ja müürid helendavad. Püüdmisel joonistab pliiats ühe pildi: pealuud (osa jääbki lauale), kummitused, silm, hauakivi, pomm, nahkhiired, leegid, tabalukk, lipp ja harva ka ämblik või lendav taldrik. Kümne ja enama täpi saagi keskele jääb suur pealuu.',
      'Punktid: väikesed üllatused. Viis oma täppi reas looklevad, plussmärk sähvatab, neli täppi ruudus panevad südame tuksuma, kahe müüri ühendamisel jookseb mööda müüri välk ja juhtima minejale tuleb kroon. Kui vastane pole kuus tundi käinud, magab tema täpp. Need on meelega haruldased.',
      'Punktid: mängu lõpus süttivad võitja täpid ja sajab konfetti. Lõpukaardil on nupp „Vaata kordust“, mis näitab kogu mängu kiirelt uuesti.',
      'Punktid: mängu tekst on nüüd käekirjas, nagu paberile kirjutatud.'
    ]
  },
  {
    version: '2026.12.24',
    changes: [
      'Nuputamine: Jannel on viis uut mõistatuse liiki. Kaalud (mis kast on kõige raskem?), Arvumüür (iga kivi on kahe alumise summa), Kuju ja värv (mis pilt tabelist puudub?), Arvumõistatus („Mis arv ma olen?“) ja „Mis käib kokku?“ (jänes ja porgand, orav ja …).',
      'Janne Nuputamise raja kaheksa mõistatust tulevad nüüd kaheteistkümne liigi seast, nii et iga rada on isemoodi. Uued liigid lähevad raja jooksul raskemaks nagu vanadki. Kaspari mõistatused jäid samaks.',
      'Punktid: igaüks saab valida, kuidas täpp lauale läheb. „Kaks puudutust“ näitab enne kohta ja paneb täpi teise puudutusega (nagu seni), „Üks puudutus“ paneb täpi kohe. Valik jääb meelde selles telefonis.',
      'Punktid: igaüks saab valida oma märgi laual, kas ring (nagu seni) või rist. Vastane näeb seda ka. Püütud täpp on nüüd oma kuju õhuke kontuur.'
    ]
  },
  {
    version: '2026.12.23',
    changes: [
      'Uus mäng Jannele: Arvutusmäng. Liitmine ja lahutamine 20 piires viiel maal ja 40 tasemel, Marjametsast Tähetornini. Iga vale vastuse järel näitab mäng, kuidas tehet arvutada: loe edasi, kümne sõbrad, kaksiktehted ja „täida kõigepealt kümme“.',
      'Arvutusmängus on Jannel sama loomasõber, kristallid ja tiitel mis Korrutusmängus. Kroonid lähevad nädala võistluse ja pere eesmärgi arvesse.',
      'Arvutusmäng on alguses peidus. Vanem lülitab selle sisse lehel Vanem → Harjutused. Vanema Korrutusmängu vaates on Janne liitmise ja lahutamise tehete tabel.',
      'Uus „Minu aasta 2026“: lapse aasta kokkuvõte lehitsetava loona. Harjutused, kõige usinam kuu, pikim seeria, lemmikharjutus, suurim areng, tähed, karikad, mängud, kleepsud ja mida Kaspar ja Janne koos tegid.',
      'Minu aasta avab lapsele vanem: Vanem → Täna → Minu aasta. Sealsamas saab mõlema lapse aastat enne ise vaadata.',
      'Kui laps on oma aastat korra vaadanud, jääb kaart tema lehe algusesse veel nädalaks, et seda saaks rahulikult uuesti vaadata.',
      'Vanema ala: Kasparile ja Jannele saab printida töölehe. Leht tehakse lapse kolmest kõige nõrgemast teemast viimase 60 päeva järgi ja vastused on teisel lehel. Ava Vanem → Täna → Prinditav tööleht. Nupp „Uued ülesanded“ teeb uue lehe.',
      'Vanema ala: Kaspari inglise keele sõnad saab printida õppetüki kaupa, kas kõik sõnad või ainult need, mida ta veel ei oska. Vastused on eraldi lehel. Ava Vanem → Täna → Prinditav tööleht.'
    ]
  },
  {
    version: '2026.12.22',
    changes: [
      'Punktid: mängu saab nüüd lõpetada kokkuleppel. Vajuta lippu ja „Paku lõpetamist“; kui vastane on nõus, võidab see, kellel on rohkem punkte. Alla anda saab endiselt.',
      'Punktid: vanema seade saab teate ka siis, kui laps kutsub mängima või pakub lõpetamist. Kui käik on oodanud tund aega, tuleb mängijale meeldetuletus, ja päeva pärast veel üks. Öösel ja lapse koolipäeva ajal telefon ei piiksu.',
      'Punktid: vastase pakkumine, alla andmine ja uus värv paistavad avatud laual ise, ilma lehte uuesti avamata.',
      'Hommikune kokkuvõte „Eile“ näitab nüüd ka Kaardimängus ja Korrutusmängus võidetud tähti.',
      'Ühine eesmärk: kui vanem muudab numbreid, kehtivad need sellest nädalast. Eelmist nädalat hinnatakse selle nädala enda reeglite järgi.',
      'Korrutusmäng: õigel ajal ilma internetita mängitud duell läheb arvesse ka siis, kui telefon saab ühenduse alles päevi hiljem.',
      'Kella 17 meeldetuletus proovib uuesti, kui saatmine ebaõnnestub, ja vaheaja sõnumid sobivad aastaajaga.',
      'Rakenduse uuendamine on töökindlam: kirjafont on nüüd rakenduse enda sees.',
      'Rakendus teeb igal ööl oma andmetest kontrollitud varukoopia ja hoiab alles viimased 14.',
      'Rakenduse alus on uuendatud kõige uuematele versioonidele (Next.js 16, Node 26 ja teised). Harjutused ja mängud jäid samaks.'
    ]
  },
  {
    version: '2026.12.20',
    changes: [
      'Vanema Täna vaates on Punktide nupud Henrik ja Eneli nüüd ühel real ja sama suured kui Kaardimängu nupud. Punane number näitab endiselt, mitu mängu ootab käiku.',
      'Punktid: mängulaud on nüüd 60 × 60 (enne 45 × 45). Pooleli mängud said ka suuremaks: uued read ja veerud tulid paremale ja alla, kõik täpid, püütud alad ja punktid jäid samaks. Lõpetatud mängud jäävad 45 × 45. Täis laua nihutamine ja suumimine on telefonis sujuvam.',
      'Punktid: kui Kaspar või Janne paneb täpi mängus Henriki või Eneli vastu, tuleb vanema seadmele teade „Henrik, sinu kord!“. Teade avab kohe selle mängu. Teated lülitatakse sisse vanema telefonis: Vanem → Seaded → See seade.'
    ]
  },
  {
    version: '2026.12.19',
    changes: [
      'Nõrga leviga avaneb lapse leht kohe telefoni salvestatud koopiast; tähed, seeria ja tänased tegevused paistavad kohe hallilt ning värskenevad, kui ühendus vastab. Hallide tegevuste nuppe ei saa enne vajutada.',
      'Uus ühine eesmärk: Kaspar ja Janne teevad nädalas koos 20 harjutust (kumbki vähemalt 5) ja mõlemad saavad 2 tähte. Eesmärk ja edenemine on esilehel ja lapse lehel, lapsevanem muudab numbreid Auhindade all.',
      'Koolivaheaja režiim: vaheaja nädalal kannab ühine eesmärk vaheaja nime (🎄 Jõuluvaheaeg 21.12–3.1) ja auhind on topelt.',
      'Kurb „Eile jäi harjutamata“ aken ei tule enam pärast nädalavahetust, püha, koolivaheaja päeva või seeriakaitsega kaetud päeva.',
      'Kella 17 meeldetuletus räägib koolivaheajal puhkuse häälega.',
      'Korrutusmäng: telefoni hoiule jäänud voor ei kao enam, kui server korraks vea annab või sisselogimine aegub. Voor saadetakse hiljem uuesti ja selle tähed loetakse ainult üks kord.',
      'Kui leht peaks kokku jooksma, tuleb sõbralik vealeht nupuga „Proovi uuesti“. Lapsevanem näeb Täna vaates, kui telefonides on viimase 7 päeva jooksul vigu olnud.',
      'Turvauuendused: uuem Next.js ja teised teegid; teavitusi saadetakse ainult brauserite enda teavitusteenustesse.',
      'Pere isiklikud seadistused on nüüd ainult serveris, mitte avalikus koodis.',
      'Üle 2 aasta vanade lõpetatud inglise sõnade harjutuste üksikvastused kustutatakse öösel. Tähed, seeriad, sõnade statistika ja kokkuvõtted jäävad alles.',
      'Automaatsed testid on töökindlamad.',
      'Harjutuste paneelid on nüüd kõik ühesuurused: Korrutusmängu ja Nuputamise nupud on sama kõrged ja laiad kui teised kaardid ning pikk kirjeldus mahub kahele reale.',
      'Vanem saab ette teada, kui lapsel hakkavad valmis tehtud ülesanded otsa saama: Korrutusmängu viimane maailm, inglise keele ja õpiku viimane õppetükk, Kaspari lugemisküsimused ja tekstülesanded. Vanema seade saab teate (näiteks „jäänud 5 taset, ~2 päeva praeguses tempos“) ja sama on Täna vaates kaardil „Sisu hakkab otsa saama“.',
      'Uus mäng Punktid (täpimäng ruudulisel paberil), praegu ainult vanemale testimiseks: Vanem → Täna → Punktid. Kaks pereliiget mängivad 45 × 45 laual oma telefonist, käik korraga, ja kes rohkem vastase täppe sisse piirab, võidab. Lapsed seda veel ei näe.',
      'Punktid: mängulaud täidab nüüd kogu ekraani ja seda saab suumida. Üleval on üks kitsas riba nimede, punktide ning nuppudega „Viimane käik“ ja „Anna alla“. Täpi paned nii: puuduta punkti ja siis puuduta sama punkti uuesti. „Pass“ ja „Pane“ nuppe ega vihjemulle enam pole, suumimisel on mõistlikud piirid ja püütud ala on läbipaistvam. Seis on riba keskel (kelle kord, on oma värviga täidetud), alla andmine (valge lipp) küsib alati üle, ala püüdmisel on väike efekt ja mängu lõpus saab ühe puudutusega uue mängu alustada.',
      'Punktid on nüüd ka lastele: Kaspari ja Janne avalehe nurgas on väike Punktide nupp ja punane number näitab, mitu mängu ootab nende käiku. Vanema Täna vaates on Punktide all eraldi nupud Henrikile ja Enelile, kumbki avab mängud kohe õige inimese kohalt ja näitab samuti punast numbrit. Lapsed näevad Punkte alles siis, kui vanem lülitab selle sisse: Seaded → Mängud lastele. Sinna kolis ka Nuputamine (kummalegi lapsele oma lüliti ja proovimise nupud), see pole enam Harjutuste nimekirjas.'
,
      'Punktide leht on kompaktsem: kelle kohal mängid, on üks lüliti, pooleli mängud on lühikesed read seisu ja kelle kord, uus mäng algab ühe nime puudutusega, värv on üks rida ning lõpetatud mängud on kokku volditud. Punktide lehed on telefonis ülevalt alla tumedad, heledat riba enam pole.',
      'Punktid: ühe mängu kaks mängijat ei saa enam sama värvi. Vastase värv on valikus hall, ja kui kahel juba on sama värv, saab hiljem värvi vahetanu automaatselt uue vaba värvi.',
      'Punktid: uus mäng „Kahekesi siin“ – kaks inimest mängivad ühes telefonis, näiteks laps ja külas olev sõber. Kirjuta sõbra nimi ja alusta; telefoni antakse käikude vahel edasi. Mäng salvestub, seda saab hiljem jätkata ja nupust ✕ kustutada. Need mängud edetabelisse ei lähe.'
    ]
  },
  {
    version: '2026.12.17',
    changes: [
      'Telefoni teavitused: lapse telefon saab kell 17 lõbusa meeldetuletuse, kui ta pole täna veel midagi harjutanud (10 erinevat sõnumit vaheldumisi).',
      'Vanema seade saab teate, kui laps märgib tehtuks kodutöö, mis vajab kinnitust, või annab ära kontrolltöö.',
      'Teavitused lülitatakse sisse igas seadmes eraldi: Vanem → Seaded → „See seade“ → „Lülita teavitused sisse“.',
      'Korrutusmäng: selgeks saanud tehe, mis hiljem valesti läheb, tuleb jälle kordamisse, ja nädala eest selgeks saanud tehteid küsitakse aeg-ajalt üle.',
      'Korrutusmäng: ilma internetita lõpetatud voor jääb telefoni hoiule ja salvestub ise, kui ühendus tagasi tuleb.',
      'Korrutusmäng: Peeglisaalis ei korrata enam sama küsimust ühes voorus, kaardi rada ei jookse enam üle tasemete nimede ja duell loetakse alati ainult üks kord.',
      'Inglise sprint: kell hakkab käima alles „Alusta“ vajutamisel ja sprindis pole enam paare, kus mõlemad pooled on sama sõna.',
      'Inglise sõnade test võtab vastu mõlemad kujud, kui sõna on kirjas nagu „I’m = I am“.',
      'Matemaatika: mustriülesannete vastusevariandid on segatud järjekorras, ilma alati vale „ei ole muster“ nuputa, ja ± nuppu näidatakse ainult siis, kui vastus võib olla miinusega.',
      'Kordamise ja „Korda eksitud sõnu“ leht näeb tühjana viisakam välja; Kaardimängu ja vanema harjutuste nimekirja nimed ei murdu telefonis enam veidralt.'
    ]
  },
  {
    version: '2026.12.16',
    changes: [
      'Nuputamisel on lapse lehel oma liikuv nupp: helendav matemaatikamärkide ring, mis keerleb ja sädeleb.',
      'Nuputamine: siili tee valikutes pole enam valet teed, mis läheb üle õuna, ja õige vastus pole enam tihti teine nupp.',
      'Nuputamine: mustrid, arvuread, sudoku ja „Mis ei sobi?“ lähevad mängu lõpu poole päriselt raskemaks; metsaraja vihjetes on loomade pildid.',
      'Nuputamine mahub ka väikese telefoni ekraanile ja sünkroonimise teade ei kata enam vastuseid.',
      'Korrutusmängus on kaks uut maailma pärast Draakoni lossi: Merekuninga saar (suurte arvude korrutamine ja jagamine, jäägiga jagamine) ja Tähtede kuningriik (tekstülesanded, võrdlemine ja tagurpidi mõtlemine).'
    ]
  },
  {
    version: '2026.12.15',
    changes: [
      'Uus leht „Uuendused": esilehe versiooninumbrile vajutades näed kõiki muudatusi kuupäevade kaupa.'
    ]
  },
  {
    version: '2026.12.14',
    changes: [
      'Kleepsualbum: kleepsu saab 1 tähe eest teisele lapsele kinkida.',
      'Inglise sõnade testi järel ja ajaloos on näha sõnad, mis läksid valesti.'
    ]
  },
  {
    version: '2026.12.10',
    changes: [
      'Seeria (🔥) loeb nüüd ainult päevi, mil päeva ülesanded said tehtud.',
      'Esileht, pood ja Kaardimängu võistlus laevad kiiremini.',
      'Tähtede kulutamine ja kingitused käivad ühe korra kaudu, nii et midagi ei lähe topelt.',
      'Koodiülevaatusest leitud neli väikest viga parandatud.'
    ]
  },
  {
    version: '2026.12.09',
    changes: [
      'Korrutusmäng: nädala väljakutse loeb ainult uusi teenitud kroone.'
    ]
  },
  {
    version: '2026.12.05',
    changes: [
      'Uus mäng Korrutusmäng: kaart maailmadega, tasemed, bossid, duellid, nädala pereväljakutse ja lapsevanema statistika. Lapsevanem lülitab selle sisse.',
      'Korrutusmängu maailmad 1–8, sh Hiiglaste mäed, Muinasjutuküla ja Draakoni loss.',
      'Korrutusmängus on Janne esimene sõber ükssarvik ja Kasparul rebane.',
      'Uus kleepsualbum, mida lapsed täidavad tähtede eest; perelehel on Sipsu ja Linnu ning lisandus päikesesüsteemi leht.',
      'Lapsevanem saab kleepsualbumi iga lapse jaoks eraldi sisse või välja lülitada.',
      'Uus Nuputamine: loogikaülesanded mõlemale lapsele, lapsevanem lülitab need sisse.',
      'Kordamine küsib õigesti vastatud asju uuesti 1, 3, 7 ja 21 päeva pärast, kuni need on selgeks saanud.',
      'Alla 5 küsimusega Kordamise ring annab tähti proportsionaalselt.',
      'Tunniplaani sünkroonimisel saab mõne aine vahele jätta ja kooli enda ainenimed on õiged.'
    ]
  },
  {
    version: '2026.12.04',
    changes: [
      'Laste tunnid ja kellad tulevad nüüd kooli EduPage tunniplaanist, ka koolivaheaja ümber.',
      'Kui koduserver on maas või aeglane, avaneb rakenduse salvestatud versioon.',
      'Ajalugu laeb kuu kaupa ja on kiirem.',
      'Teadmata tähed, seeria ja trofeed näidatakse kriipsuna, mitte nullina.',
      'Enne kui ülemised lingid katkestavad Kordamise, sprindi või Pilt ja sõna ringi, küsitakse üle.',
      'Kontrolltöö viimased vastused jõuavad kindlalt kohale ja tähed makstakse päeva piirangust eraldi.',
      'Kontrolltöös loetakse sidekriips ja tühik samaks ning sobib nii USA kui Briti kirjaviis.',
      'Kordamine hindab vastuseid nagu harjutus ise ja eristab õ, ä, ö ja ü.',
      'Lapsevanem näeb mõlema lapse Kaardimängu edenemist ja saab ootele jäänud harjutuse tagasi lükata.',
      'Statistika avaneb ühe puudutusega ning lapsevanema nupud ja väljad on telefonis mugavamad.',
      'Kõik aknad sulguvad Escape-klahviga ja lehekülg nende taga ei keri.',
      'Uus matemaatikaülesannete versioon, kus õige vastus ei ole alati keskmine valik.'
    ]
  },
  {
    version: '2026.12.03',
    changes: [
      'Rakendus käivitub serveri taaskäivituse järel ise uuesti.',
      'Turvaparandused serveri tarkvaras.'
    ]
  },
  {
    version: '2026.12.01',
    changes: [
      '„Koolis tulemas" jääb lapse lehel lahti.',
      'Lapsevanem saab õpiku inglise keele testi kohe avada.'
    ]
  },
  {
    version: '2026.11.28',
    changes: [
      'Kaardimängu kaardid on satelliidipildi peal ja kuulsad tipud on märgitud ▲-ga.'
    ]
  },
  {
    version: '2026.11.21',
    changes: [
      'Sõnavara nimi on nüüd English ja peatükkide nimekiri on kompaktsem; avatud on peatükk, millega Kaspar parasjagu tegeleb.',
      'Iga telefon on seotud oma lapsega; teise lapse telefonis avaneb leht „see pole sinu seade".',
      'Lapse lehel on näha tulevad kontrolltööd ja kodutööd kooli infovoost.'
    ]
  },
  {
    version: '2026.11.20',
    changes: [
      'Uued inglise keele lisatestid, mis avanevad pärast peatüki sõnade testi.',
      'Kordamine küsib vigu uuesti uute numbritega ja loeb need selgeks kahe päeva jooksul.',
      'Kasparu matemaatika raskus kohandub tema tulemustega.',
      '42 uut lugemisteksti ja teemad vahelduvad igas ringis.',
      '50–74% tulemuse eest saab pool tähte ja lühikesed ringid annavad tähti proportsionaalselt.',
      'Liiga kiiresti tehtud harjutused jäävad lapsevanema otsust ootama.',
      'Lastele lihtsamad tekstid ja lapsevanemale arusaadavad põhjused.',
      'Loodusõpetuse õpiku ülesanded üle loetud ja vead parandatud.',
      'Turvalisuse parandused: sisselogimise piirang, tühistatavad sessioonid ja iga seade oma lapse küljes.'
    ]
  },
  {
    version: '2026.11.15',
    changes: [
      'Valesti läinud inglise sõnu küsitakse uuesti alles ringi lõpus.',
      'Turvaparandused serveri tarkvaras.'
    ]
  },
  {
    version: '2026.11.06',
    changes: [
      'Eluka tuba on telefonis mängimiseks ümber tehtud.'
    ]
  },
  {
    version: '2026.11.05',
    changes: [
      'Eluka demo lapsevanema seadetes: tuba täidab telefoni ekraani, päris kell, pesa ja lamp.'
    ]
  },
  {
    version: '2026.11.04',
    changes: [
      'Kaardimängu ringid on ajaloos näha.'
    ]
  },
  {
    version: '2026.10.31',
    changes: [
      'Lapsevanem saab Kaardimängu otse esilehelt mängida.',
      'Kaardimängu võistluse tulemused näidatakse igale mängijale ja viimastest päevadest tuletatakse meelde.'
    ]
  },
  {
    version: '2026.10.23',
    changes: [
      'Kaardimängu maailmakaardile lisandusid Mered: 16 merd ja lahte.',
      'Iga mängija jaoks Kaardimängu saavutuste riiul.',
      'Kaardimängu võistlusel on valitud kaardid märgitud, teised lukus ning võistluse saab tühistada ja kustutada.'
    ]
  }
];
