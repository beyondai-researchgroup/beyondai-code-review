export type Lang = 'sr' | 'en';

export interface Translations {
  finish: string;
  theme: { dark: string; light: string };

  loaderTitle: string;
  loaderSubtitle: string;
  repoUrlLabel: string;
  prNumberLabel: string;
  tokenLabel: string;
  loadPr: string;
  loading: string;
  repoUrlError: string;
  prNumberError: string;
  tokenError: string;
  invalidRepoUrl: string;
  genericError: string;

  changedFiles: string;
  noChangedFiles: string;
  statusAdded: string;
  statusRemoved: string;
  statusModified: string;

  loadingDiff: string;
  diffError: string;
  diffUnavailable: string;

  chatEmpty: string;
  chatPlaceholder: string;
  /** Intro tour's one-message chat gate — shown as the textarea placeholder once the cap is reached. */
  chatLimitReached: string;
  send: string;
  disclaimer: string;
  aiError: string;
  chips: string[];
  /** Stops a running AI reply. */
  stop: string;
  /** Appended to an AI reply that was cut off by the participant; the backend stores the same marker. */
  chatStopped: string;
  chatExpand: string;
  chatCollapse: string;

  expandFileList: string;
  collapseFileList: string;
  expandDiff: string;
  collapseDiff: string;
  expandChat: string;
  collapseChat: string;
  hybridOpenChat: string;
  hybridCloseChat: string;
  hybridChatTitle: string;
  hybridAskAi: string;
  hybridChatHint: string;
  hybridChatHintDismiss: string;

  queueStartTitle: string;
  queueProgress: string;
  queueRemaining: string;
  queueNote: string;
  queueStart: string;
  queueContinue: string;
  queueInterrupted: string;
  queueSavedTitle: string;
  queueSavedLead: string;
  queueSavedLeadLast: string;
  queueNext: string;
  queueFinish: string;
  nextStepsTitle: string;
  nextStepsLead: string;
  nextStepsLeadTimedOut: string;
  nextStepsHeading: string;
  nextStepsTlxName: string;
  nextStepsTlxDesc: string;
  nextStepsSurveyName: string;
  nextStepsSurveyDesc: string;
  nextStepsDuration: string;
  nextStepsContinue: string;
  /** Intro tutorial: only the workload scale follows (no post-session questionnaire). */
  nextStepsLeadIntro: string;
  nextStepsDurationIntro: string;

  loadRepoContext: string;
  repoContextLoading: string;
  repoContextLoaded: string;
  repoContextError: string;

  prDescription: string;
  prDescriptionEmpty: string;

  modeLabel: string;
  modeAiTitle: string;
  modeAiDesc: string;
  modeReportTitle: string;
  modeReportDesc: string;

  reportLoading: string;
  reportRetry: string;
  reportError: string;
  searchPlaceholder: string;
  searchNoMatches: string;

  finishModalTitle: string;
  finishModalCommentLabel: string;
  finishModalCommentPlaceholder: string;
  finishModalHint: string;
  finishModalAccept: string;
  finishModalReject: string;
  decisionError: string;

  summary: string;
  showFullDescription: string;

  quoteToChat: string;

  studyParticipantLabel: string;
  studyParticipantPlaceholder: string;
  studyParticipantRequired: string;
  studyParticipantNotFound: string;
  /** Shown when a non-test participant tries the bare-id form — they must use their personal link. */
  studyPersonalLinkRequired: string;
  /** Shown when a `?link=` token from the URL is unknown or expired — no fallback to the id form. */
  studyLinkInvalid: string;
  studyAllDone: string;
  studyLogin: string;
  studySessionLabel: string;
  studyConsentRequiredTitle: string;
  studyConsentRequiredText: string;
  studyGoToConsent: string;
  studyBaselineRequiredTitle: string;
  studyBaselineRequiredText: string;
  /** Laboratory design: the researcher has not opened this session yet. */
  studyWaitingTitle: string;
  studyWaitingText: string;
  /** "{time}" is replaced by the time the session can be opened. */
  studyWaitingUnlock: string;
  studyReviewWaitingTitle: string;
  studyReviewWaitingText: string;
  /** How to fit the headset, shown before the signal check (four drawings, their steps and a "Continue" button for the participant). */
  deviceFit: {
    title: string;
    intro: string;
    legend: string;
    steps: { title: string; body: string }[];
    nextTitle: string;
    nextText: string;
    continue: string;
  };
  /** Headset signal check shown before the instrument setup (two live head diagrams and a "Continue" button the researcher presses). */
  signalCheck: {
    title: string;
    intro: string;
    contactTitle: string;
    contactHint: string;
    eegTitle: string;
    eegHint: string;
    good: string;
    fair: string;
    poor: string;
    unknown: string;
    overall: string;
    noDevice: string;
    noSignal: string;
    continue: string;
    continueHint: string;
    headLabel: string;
    error: string;
  };
  /** Guided baseline (5 one-minute phases) recorded before each laboratory session. */
  baseline: {
    title: string;
    intro: string;
    introNote: string;
    begin: string;
    phaseOf: string;
    start: string;
    secondsLeft: string;
    next: string;
    finishing: string;
    doneTitle: string;
    doneText: string;
    continue: string;
    error: string;
    retry: string;
    loading: string;
    closedEyesHint: string;
    eegMissing: string;
    readingLabel: string;
    typingPlaceholder: string;
    /** The reading and typing text of the first and of the second laboratory session (same topic, different text). */
    readingText: string;
    typingText: string;
    readingText2: string;
    typingText2: string;
    phases: Record<'EYES_OPEN' | 'EYES_CLOSED' | 'REST' | 'READING' | 'TYPING', { title: string; instruction: string }>;
  };
  /** Fixed comment recorded on a timer-driven auto-submit (Decision=TimedOut) — see
   *  AppComponent.onTimerExpired. Not shown as a UI label, just the stored comment text. */
  studyTimerExpiredComment: string;
  /** Small caption above the countdown of the review. */
  studyTimerLabel: string;
  tour: {
    next: string;
    back: string;
    skip: string;
    done: string;
    welcomeTitle: string;
    /** Same step when the research hides the BeyondAI branding. */
    welcomeTitleNeutral: string;
    welcomeBody: string;
    fileListTitle: string;
    fileListBody: string;
    summaryTitle: string;
    summaryBody: string;
    diffTitle: string;
    diffBody: string;
    quoteTitle: string;
    quoteBody: string;
    chatTitle: string;
    chatBody: string;
    reportTitle: string;
    reportBody: string;
    searchTitle: string;
    searchBody: string;
    askQuestionTitle: string;
    askQuestionBody: string;
    switchToReportTitle: string;
    switchToReportBody: string;
    switchToAiTitle: string;
    switchToAiBody: string;
    decisionBtnTitle: string;
    decisionBtnBody: string;
    finishModalTitle: string;
    finishModalBody: string;
    /** Laboratory introduction: the two review environments are the documentation and the AI mode (documentation + AI assistant). */
    timerTitle: string;
    timerBody: string;
    timerBodyAuto: string;
    labDocTitle: string;
    labDocBody: string;
    labSearchBody: string;
    labChatBody: string;
    labSwitchToAiTitle: string;
    labSwitchToAiBody: string;
  };
}

export const translations: Record<Lang, Translations> = {
  sr: {
    finish: 'Donesi odluku',
    theme: { dark: 'Tamna', light: 'Svetla' },

    loaderTitle: 'Code Review AI',
    loaderSubtitle: 'Analiziraj Pull Request uz pomoć AI asistenta',
    repoUrlLabel: 'GitHub repozitorijum URL',
    prNumberLabel: 'Broj Pull Requesta',
    tokenLabel: 'GitHub Token',
    loadPr: 'Učitaj PR',
    loading: 'Učitavanje…',
    repoUrlError: 'Unesite validan GitHub URL (npr. https://github.com/owner/repo)',
    prNumberError: 'Unesite broj PR-a',
    tokenError: 'Token je obavezan',
    invalidRepoUrl: 'Nevažeći URL repozitorijuma. Primer: https://github.com/owner/repo',
    genericError: 'Došlo je do greške. Pokušajte ponovo.',

    changedFiles: 'Izmenjeni fajlovi',
    noChangedFiles: 'Nema izmenjenih fajlova.',
    statusAdded: 'dodato',
    statusRemoved: 'obrisano',
    statusModified: 'izmenjeno',

    loadingDiff: 'Učitavanje diffa…',
    diffError: 'Greška pri učitavanju diffa.',
    diffUnavailable: 'Diff nije dostupan za ovaj fajl (binarni fajl ili previše izmena).',

    chatEmpty: 'Postavite pitanje o ovom Pull Requestu koristeći unos ispod ili odaberite jedno od brzih pitanja.',
    chatPlaceholder: 'Postavite pitanje o ovom PR-u…',
    chatLimitReached: 'U ovom uvodnom koraku možete poslati samo jedno pitanje.',
    send: 'Pošalji',
    disclaimer: '⚠️ Ovaj alat pruža obrazovnu analizu. Konačnu odluku o PR-u donosi programer.',
    aiError: '_Greška pri komunikaciji s AI asistentom._',
    chips: [
      'Objasni šta radi ovaj PR ukratko',
      'Kako su pokriveni test slučajevi?'
    ],
    stop: 'Zaustavi',
    chatStopped: '_[odgovor prekinut]_',
    chatExpand: 'Proširi chat',
    chatCollapse: 'Smanji chat',

    expandFileList: 'Proširi listu fajlova',
    collapseFileList: 'Smanji listu fajlova',
    expandDiff: 'Proširi diff pregled',
    collapseDiff: 'Smanji diff pregled',
    expandChat: 'Proširi chat',
    collapseChat: 'Smanji chat',
    hybridOpenChat: 'Otvori chat',
    hybridCloseChat: 'Zatvori chat',
    hybridChatTitle: 'AI chat',
    hybridAskAi: 'Pitaj AI asistenta',
    hybridChatHint: 'U ovoj sesiji pored dokumentacije možete da koristite i AI asistenta. Otvorite ga dugmetom „Pitaj AI asistenta“ u donjem desnom uglu.',
    hybridChatHintDismiss: 'U redu',

    queueStartTitle: 'Pregled Pull Request-ova',
    queueProgress: 'Pull Request {index} od {total}',
    queueRemaining: 'Završeno: {done} od {total}. Možete da napravite pauzu između Pull Request-ova i da se vratite preko istog linka, napredak se pamti.',
    queueNote: 'Vreme se meri od trenutka kad se Pull Request učita do trenutka kad donesete odluku. Pritisnite dugme kad ste spremni.',
    queueStart: 'Počni pregled',
    queueContinue: 'Nastavi pregled',
    queueInterrupted: 'Ovaj Pull Request je već bio otvoren, a pregled nije završen. Učitaće se ponovo, od početka.',
    queueSavedTitle: 'Odluka je sačuvana',
    queueSavedLead: 'Završeno: {done} od {total}. Sledeći Pull Request počinje tek kad Vi pritisnete dugme.',
    queueSavedLeadLast: 'Završili ste sve Pull Request-ove. Hvala!',
    queueNext: 'Nazad na listu',
    queueFinish: 'Završi',
    nextStepsTitle: 'Hvala! Vaša odluka je sačuvana.',
    nextStepsLead: 'Završili ste pregled Pull Request-a. Ostala su još dva kratka koraka pre kraja ove sesije.',
    nextStepsLeadTimedOut: 'Vreme za pregled Pull Request-a je isteklo i odluka je automatski sačuvana. Ostala su još dva kratka koraka pre kraja ove sesije.',
    nextStepsHeading: 'Sledeći koraci',
    nextStepsTlxName: 'Procena opterećenja (NASA-TLX)',
    nextStepsTlxDesc: 'Kratko ćete oceniti koliko vam je zadatak bio zahtevan i naporan.',
    nextStepsSurveyName: 'Kratak upitnik o sesiji',
    nextStepsSurveyDesc: 'Pet kratkih pitanja o tome kako ste se snašli u ovoj sesiji.',
    nextStepsDuration: 'Oba koraka zajedno traju ne više od 5 minuta.',
    nextStepsContinue: 'Nastavi na procenu opterećenja',
    nextStepsLeadIntro: 'Završili ste uvodni pregled. Preostala je još jedna kratka skala, a zatim počinje pravi deo istraživanja.',
    nextStepsDurationIntro: 'Traje svega nekoliko minuta.',

    loadRepoContext: 'Učitaj kontekst repozitorijuma',
    repoContextLoading: 'Učitavanje konteksta…',
    repoContextLoaded: 'Kontekst repozitorijuma učitan',
    repoContextError: 'Greška pri učitavanju konteksta repozitorijuma.',

    prDescription: 'Opis PR-a',
    prDescriptionEmpty: 'Ovaj PR nema opis.',

    modeLabel: 'Način pregleda',
    modeAiTitle: 'AI Mode',
    modeAiDesc: 'Postavljajte pitanja AI asistentu o PR-u u realnom vremenu',
    modeReportTitle: 'Wiki Mode',
    modeReportDesc: 'Dobijte detaljan pisani izveštaj o PR-u, bez chata',

    reportLoading: 'Generišem detaljan izveštaj o PR-u…',
    reportRetry: 'Pokušaj ponovo',
    reportError: 'Greška pri generisanju izveštaja.',
    searchPlaceholder: 'Pretraga u dokumentaciji…',
    searchNoMatches: 'Nema rezultata',

    finishModalTitle: 'Završite review',
    finishModalCommentLabel: 'Komentar o Pull Requestu',
    finishModalCommentPlaceholder: 'Unesite komentar o ovom Pull Requestu…',
    finishModalHint: 'Unesite komentar da biste nastavili.',
    finishModalAccept: 'Prihvati',
    finishModalReject: 'Odbaci',
    decisionError: 'Greška prilikom čuvanja odluke. Pokušajte ponovo.',

    summary: 'Sažetak',
    showFullDescription: 'Prikaži ceo opis →',

    quoteToChat: '💬 Citiraj u chat',

    studyParticipantLabel: 'Participant ID',
    studyParticipantPlaceholder: 'npr. 001',
    studyParticipantRequired: 'Unesite Participant ID',
    studyParticipantNotFound: 'Ispitanik sa ovim ID-em nije pronađen.',
    studyPersonalLinkRequired: 'Ovom ispitaniku se može pristupiti samo preko ličnog linka koji ste dobili.',
    studyLinkInvalid: 'Ovaj link nije validan ili je istekao. Obratite se istraživaču za novi link.',
    studyAllDone: 'Sve sesije za ovog ispitanika su završene. Hvala na učešću!',
    studyLogin: 'Prijavi se',
    studySessionLabel: 'Sesija',
    studyConsentRequiredTitle: 'Potreban je pristanak za učešće',
    studyConsentRequiredText: 'Pre nego što nastavite, potrebno je da date pristanak za učešće u istraživanju i (ako još niste) popunite REI-40 i Big Five upitnike koje ste dobili mejlom.',
    studyGoToConsent: 'Idi na formu za pristanak',
    studyBaselineRequiredTitle: 'Čeka se podešavanje instrumenta',
    studyBaselineRequiredText: 'Pre prve eksperimentalne sesije istraživač treba da završi podešavanje instrumenta. Javite se istraživaču i pokušajte ponovo kada vam on to potvrdi.',
    studyWaitingTitle: 'Sačekajte istraživača',
    studyWaitingText: 'Istraživač još nije otvorio ovu sesiju. Obratite mu se kad budete spremni.',
    studyWaitingUnlock: 'Sesija može da se otvori posle {time}.',
    studyReviewWaitingTitle: 'Merenje je završeno',
    studyReviewWaitingText: 'Sačekajte istraživača. Zadatak počinje tek kad Vas on pusti, a ova stranica će se sama otvoriti.',
    deviceFit: {
      title: 'Postavljanje uređaja',
      intro: 'Pogledajte sva četiri koraka, pa probajte sami uz pomoć istraživača. Istraživač je pre toga navlažio senzore i uključio uređaj.',
      legend: 'senzor (dodiruje glavu)',
      steps: [
        { title: 'Navucite ga pažljivo', body: 'Polako ga prevucite preko glave. Kućište sa natpisom EMOTIV dolazi iznad i iza levog uha.' },
        { title: 'Iza levog uha, na kožu', body: 'Sklonite kosu. Crni deo mora ravno da leži na koži iza uha, uz blag pritisak. Po potrebi ga malo savijte.' },
        { title: 'Čelo: tri prsta iznad obrva', body: 'Prednju ručicu namestite tako da senzori budu na čelu, otprilike tri prsta iznad obrva.' },
        { title: 'Zadnja ručica preko temena', body: 'Kraću ručicu pomerite nekoliko puta tamo-amo kroz kosu, da senzor dođe do kože glave.' }
      ],
      nextTitle: 'Šta sledi',
      nextText: 'Kada postavite uređaj, pritisnite dugme ispod. Na sledećoj stranici se proverava signal: kada su sve elektrode zelene, spremni ste. Ako neka nije, držite taj senzor blago pritisnut nekoliko sekundi ili ga pomerite kroz kosu. Ako i dalje nije zelena, pozovite istraživača.',
      continue: 'Uređaj je postavljen, nastavi'
    },
    signalCheck: {
      title: 'Provera signala',
      intro: 'Istraživač postavlja uređaj na Vašu glavu. Ostanite mirni dok se signal ne stabilizuje. Merenje počinje tek kad istraživač potvrdi da je signal dobar.',
      contactTitle: 'Kontakt elektroda',
      contactHint: 'Koliko dobro svaka elektroda dodiruje glavu.',
      eegTitle: 'Kvalitet EEG signala',
      eegHint: 'Koliko je dobar signal koji se snima.',
      good: 'dobro',
      fair: 'srednje',
      poor: 'loše',
      unknown: 'nepoznato',
      overall: 'Ukupno',
      noDevice: 'Uređaj nije povezan. Obratite se istraživaču.',
      noSignal: 'Nema signala. Proverite da li je uređaj uključen i na glavi.',
      continue: 'Nastavi',
      continueHint: 'Ovo dugme pritiska istraživač kad je signal stabilan.',
      headLabel: 'Raspored elektroda na glavi',
      error: 'Signal trenutno nije moguće pročitati. Pokušavam ponovo.'
    },
    baseline: {
      title: 'Podešavanje instrumenta',
      intro: 'Pre zadatka sledi pet kratkih aktivnosti, ukupno oko {duration} minuta. Pratite uputstvo na ekranu i ostanite mirni, bez pokreta glave.',
      introNote: 'Aktivnosti se smenjuju same. Jedan zvučni signal označava kraj jedne i početak sledeće aktivnosti, pa ne morate ništa da kliknete.',
      begin: 'Počni merenje',
      phaseOf: 'Aktivnost {n} od {total}',
      start: 'Počni',
      secondsLeft: 'preostalo vreme: {s} s',
      next: 'Sledeća aktivnost',
      finishing: 'Završavam…',
      doneTitle: 'Početno merenje je završeno',
      doneText: 'Hvala. Sada sledi zadatak.',
      continue: 'Nastavi na zadatak',
      error: 'Došlo je do greške. Obratite se istraživaču.',
      retry: 'Pokušaj ponovo',
      loading: 'Učitavanje…',
      eegMissing: 'EEG uređaj nije povezan, pa merenje ne može da počne. Obratite se istraživaču. Dugme će se otključati čim se uređaj poveže.',
      closedEyesHint: 'Kad čujete zvučni signal, otvorite oči. Sledeća aktivnost počinje odmah.',
      readingLabel: 'Čitajte tekst u sebi:',
      typingPlaceholder: 'Ovde kucajte…',
      readingText: 'Srbija ima bogatu istoriju koja počinje još u praistoriji. Na njenoj teritoriji nalaze se Lepenski vir i Vinča, kulturna nalazišta koja spadaju među najstarija u Evropi. U antičko doba ove krajeve su naseljavala ilirska, tračka i keltska plemena, a potom ih je zauzelo Rimsko carstvo. Na prostoru današnje Srbije rođeno je čak sedamnaest rimskih careva, među njima i Konstantin Veliki, rođen u Nišu. Srbi su se na Balkan doselili u šestom i sedmom veku. U srednjem veku nastala je samostalna kneževina, zatim kraljevina, a za vreme cara Dušana u četrnaestom veku i carstvo koje se prostiralo od Dunava do Egejskog mora. Dušanov zakonik, donet 1349. godine, ubraja se među najvažnije pravne spomenike tog doba. Posle Kosovske bitke 1389. godine zemlja je postepeno došla pod osmansku vlast, a Smederevo je 1459. godine palo kao poslednja prestonica. Prvi srpski ustanak, koji je 1804. godine vodio Karađorđe Petrović, i Drugi srpski ustanak, 1815. godine pod vođstvom Miloša Obrenovića, doveli su do obnove srpske države. Berlinski kongres je 1878. godine priznao nezavisnost kneževine, a 1882. godine proglašeno je kraljevstvo. Posle Prvog svetskog rata Srbija je ušla u sastav Kraljevine Srba, Hrvata i Slovenaca, koja je kasnije postala Jugoslavija. Tokom devedesetih godina Jugoslavija se raspala, a 2006. godine Srbija je ponovo postala potpuno samostalna država.',
      typingText: 'Prema popisu stanovništva iz 2022. godine Srbija je imala oko 6,6 miliona stanovnika, ne računajući Kosovo i Metohiju. Najveći grad je Beograd, u kome živi oko 1,7 miliona ljudi, odnosno četvrtina stanovništva zemlje. Posle Beograda najveći gradovi su Novi Sad, Niš i Kragujevac. Broj stanovnika se smanjuje već nekoliko decenija zbog niskog nataliteta i iseljavanja mladih, a prosečna starost iznosi oko 44 godine. Većinu stanovništva čine Srbi, a među manjinama najbrojniji su Mađari, Romi i Bošnjaci. Pored srpskog jezika, u pojedinim opštinama službeno se koriste i mađarski, slovački, rumunski, rusinski i hrvatski jezik. Većina građana pripada Srpskoj pravoslavnoj crkvi, a među verskim zajednicama ima i katolika, muslimana i protestanata.',
      readingText2: 'Srbija se nalazi u jugoistočnoj Evropi, na spoju Panonske nizije i Balkanskog poluostrva. Bez Kosova i Metohije ima površinu od oko 77.500 kvadratnih kilometara. Na severu se graniči sa Mađarskom, na istoku sa Rumunijom i Bugarskom, na jugu sa Severnom Makedonijom, a na zapadu sa Hrvatskom, Bosnom i Hercegovinom i Crnom Gorom. Severni deo zemlje, Vojvodina, ravničarski je kraj plodne zemlje, dok su središnji i južni delovi pretežno brdoviti i planinski. Najviši vrh je Midžor na Staroj planini, visok 2169 metara, a poznate planine su i Kopaonik, Tara i Zlatibor. Kroz Srbiju teku velike reke. Dunav ima u njoj tok dug oko 588 kilometara i na tom putu prolazi kroz Đerdapsku klisuru, jednu od najvećih rečnih klisura u Evropi. Sava se uliva u Dunav kod Beograda, a Tisa teče kroz Vojvodinu i uliva se u Dunav kod Titela. Velika Morava, nastala spajanjem Zapadne i Južne Morave, protiče kroz središte zemlje. Najveći gradovi nastali su uz reke: Beograd na ušću Save u Dunav, Novi Sad na Dunavu, a Niš na reci Nišavi. Klima je umereno kontinentalna, sa toplim letima i hladnim zimama, a padavina je više u planinama nego u ravnici. Zemlja ima i nekoliko nacionalnih parkova, među kojima su Đerdap, Tara, Kopaonik i Fruška gora.',
      typingText2: 'Srpski jezik se piše na dva pisma, ćiriličnom i latiničnom, a ćirilica je prema Ustavu službeno pismo. Ivo Andrić je 1961. godine dobio Nobelovu nagradu za književnost, a njegov najpoznatiji roman je Na Drini ćuprija. Nikola Tesla, čuveni pronalazač i inženjer, bio je srpskog porekla. Slava, porodični praznik posvećen svetitelju zaštitniku, upisana je na UNESCO listu nematerijalne kulturne baštine, kao i kolo i pevanje uz gusle. U Guči se svake godine održava sabor trubača, a u Novom Sadu festival Egzit, koji je počeo 2000. godine. Među omiljenim jelima su sarma, pasulj i ćevapi, a tradicionalno piće je rakija. Svake godine u Beogradu se održava i Sajam knjiga.',
      phases: {
        EYES_OPEN: { title: 'Oči otvorene', instruction: 'Gledajte u krst na sredini ekrana i ostanite opušteni i mirni.' },
        EYES_CLOSED: { title: 'Oči zatvorene', instruction: 'Zatvorite oči i ostanite opušteni i mirni. Kad čujete zvučni signal, otvorite oči.' },
        REST: { title: 'Pauza', instruction: 'Opustite se. Ne morate ništa da radite, samo mirno gledajte u ekran.' },
        READING: { title: 'Čitanje u tišini', instruction: 'Čitajte tekst u sebi, ne naglas.' },
        TYPING: { title: 'Prekucavanje teksta', instruction: 'Prekucajte prikazani tekst u polje ispod.' }
      }
    },
    studyTimerExpiredComment: 'Vreme za pregled je isteklo - automatski poslato.',
    studyTimerLabel: 'Preostalo vreme',
    tour: {
      next: 'Dalje →',
      back: '← Nazad',
      skip: 'Preskoči tur',
      done: 'Razumem, hoću sam da probam',
      welcomeTitle: 'Dobrodošli u BeyondAI',
      welcomeTitleNeutral: 'Dobrodošli',
      welcomeBody: 'Ovaj kratak vodič će vas provesti kroz sve delove aplikacije koje ćete koristiti tokom pregleda Pull Requesta. Kliknite „Dalje" da nastavite, ili „Preskoči tur" ako želite odmah sami da istražujete.',
      fileListTitle: 'Lista izmenjenih fajlova',
      fileListBody: 'Ovde vidite sve fajlove koje ovaj Pull Request menja. Kliknite na fajl da otvorite njegove izmene (diff) u srednjem panelu.',
      summaryTitle: 'Sažetak PR-a',
      summaryBody: 'Kratak automatski sažetak Pull Requesta. Klikom na „Prikaži ceo opis" otvara se pun opis koji je autor PR-a napisao.',
      diffTitle: 'Pregled izmena (diff)',
      diffBody: 'Zeleno su dodate linije koda, crveno obrisane. Ovde čitate šta je tačno promenjeno u fajlu koji ste izabrali.',
      quoteTitle: 'Citiranje koda u chat',
      quoteBody: 'Ako selektujete deo koda mišem, pojaviće se dugme „Citiraj u chat" - tako možete pitati AI asistenta konkretno o toj liniji ili bloku koda.',
      chatTitle: 'Chat sa AI asistentom',
      chatBody: 'Ovde postavljate pitanja AI asistentu o Pull Requestu - slobodnim tekstom ili klikom na ponuđena brza pitanja. Asistent odgovara na osnovu koda i opisa PR-a, ali nikad ne kaže da li treba odobriti ili odbaciti PR - tu odluku uvek donosite vi.',
      reportTitle: 'Tehnički izveštaj',
      reportBody: 'Umesto chata, ovde dobijate detaljan pisani tehnički izveštaj o projektu i PR-u. Možete pretraživati dokument pomoću polja za pretragu na vrhu.',
      searchTitle: 'Pretraga dokumentacije',
      searchBody: 'Ukucajte pojam ovde da pronađete sva mesta gde se pominje u izveštaju - strelice vas vode kroz rezultate, a „✕" briše pretragu.',
      askQuestionTitle: 'Vaš red - postavite pitanje',
      askQuestionBody: 'Sada probajte sami: ukucajte bilo koje pitanje o ovom PR-u u polje ispod i pošaljite ga. Sačekajte pravi odgovor od AI asistenta, pa kliknite „Dalje" da nastavite.',
      switchToReportTitle: 'Prelazimo na Wiki Mode',
      switchToReportBody: 'Ova sesija je u AI Mode-u, ali u drugim sesijama možete dobiti Wiki Mode. Da biste ga videli uživo, sada ćemo privremeno prebaciti ovaj panel - umesto chata, dobijate gotov tehnički izveštaj koji možete pretraživati.',
      switchToAiTitle: 'Prelazimo na AI Mode',
      switchToAiBody: 'Ova sesija je u Wiki Mode-u, ali u drugim sesijama možete dobiti AI Mode. Da biste ga videli uživo, sada ćemo privremeno prebaciti ovaj panel - umesto izveštaja, postavljate pitanja asistentu u realnom vremenu.',
      decisionBtnTitle: 'Donošenje odluke',
      decisionBtnBody: 'Kada ste spremni, ovim dugmetom otvarate formu za finalnu odluku o Pull Requestu.',
      finishModalTitle: 'Forma za odluku - vaš red',
      finishModalBody: 'Ovo je poslednji korak. Za ovu vežbu upišite kratak komentar (npr. „Intro") i kliknite „Prihvati" ili „Odbaci" - nije bitno koje, ovo je samo vežba. To će vas automatski prebaciti na NASA-TLX upitnik, gde vas čeka sličan kratak vodič.',
      timerTitle: 'Tajmer',
      timerBody: 'Ovo je tajmer. U pravoj sesiji pokazuje koliko vremena imate za pregled. U poslednjem minutu postaje crven. Kada vreme istekne, nastavlja da teče u minus, ali vas niko ne prekida: služi samo da pratite vreme.',
      timerBodyAuto: 'Ovo je tajmer. U pravoj sesiji pokazuje koliko vremena imate za pregled. U poslednjem minutu postaje crven, a kada vreme istekne, vaša odluka se šalje automatski.',
      labDocTitle: 'Dokumentacija',
      labDocBody: 'Ovde je tehnička dokumentacija projekta i ovog Pull Requesta, podeljena u sekcije. Kliknite na naslov sekcije da je otvorite ili zatvorite; više sekcija može biti otvoreno istovremeno.',
      labChatBody: 'Ispod dokumentacije je chat sa AI asistentom. Pitanja možete postaviti slobodnim tekstom ili klikom na ponuđena brza pitanja. Asistent odgovara na osnovu koda i opisa PR-a, ali nikad ne kaže da li treba odobriti ili odbaciti PR - tu odluku uvek donosite vi. Dugme „Proširi" u zaglavlju chata ga povećava kada vam treba više prostora. U ovoj probnoj sesiji ne morate ništa da pišete.',
      labSearchBody: 'Ukucajte pojam ovde da pronađete sva mesta gde se pominje u dokumentaciji - strelice vas vode kroz rezultate, a „✕" briše pretragu.',
      labSwitchToAiTitle: 'Prelazimo na AI mode',
      labSwitchToAiBody: 'U nekim sesijama uz dokumentaciju dobijate i AI asistenta. Da biste ga videli uživo, sada ćemo prebaciti ovaj panel: dokumentacija ostaje, a dobijate i dugme „Pitaj AI asistenta" koje otvara chat.',
    },
  },
  en: {
    finish: 'Make a decision',
    theme: { dark: 'Dark', light: 'Light' },

    loaderTitle: 'Code Review AI',
    loaderSubtitle: 'Analyze Pull Requests with AI assistance',
    repoUrlLabel: 'GitHub Repository URL',
    prNumberLabel: 'Pull Request Number',
    tokenLabel: 'GitHub Token',
    loadPr: 'Load PR',
    loading: 'Loading…',
    repoUrlError: 'Enter a valid GitHub URL (e.g. https://github.com/owner/repo)',
    prNumberError: 'Enter the PR number',
    tokenError: 'Token is required',
    invalidRepoUrl: 'Invalid repository URL. Example: https://github.com/owner/repo',
    genericError: 'An error occurred. Please try again.',

    changedFiles: 'Changed Files',
    noChangedFiles: 'No changed files.',
    statusAdded: 'added',
    statusRemoved: 'removed',
    statusModified: 'modified',

    loadingDiff: 'Loading diff…',
    diffError: 'Error loading diff.',
    diffUnavailable: 'Diff not available for this file (binary file or too many changes).',

    chatEmpty: 'Ask a question about this Pull Request using the input below or select one of the quick questions.',
    chatPlaceholder: 'Ask a question about this PR…',
    chatLimitReached: 'You can only send one question during this Intro step.',
    send: 'Send',
    disclaimer: '⚠️ This tool provides educational analysis. The final decision on the PR is made by the developer.',
    aiError: '_Error communicating with the AI assistant._',
    chips: [
      'Briefly explain what this PR does',
      'How are test cases covered?'
    ],
    stop: 'Stop',
    chatStopped: '_[response stopped]_',
    chatExpand: 'Expand chat',
    chatCollapse: 'Collapse chat',

    expandFileList: 'Expand file list',
    collapseFileList: 'Collapse file list',
    expandDiff: 'Expand diff viewer',
    collapseDiff: 'Collapse diff viewer',
    expandChat: 'Expand chat',
    collapseChat: 'Collapse chat',
    hybridOpenChat: 'Open chat',
    hybridCloseChat: 'Close chat',
    hybridChatTitle: 'AI chat',
    hybridAskAi: 'Ask the AI assistant',
    hybridChatHint: 'In this session you can use the AI assistant alongside the documentation. Open it with the “Ask the AI assistant” button in the bottom-right corner.',
    hybridChatHintDismiss: 'Got it',

    queueStartTitle: 'Pull Request review',
    queueProgress: 'Pull Request {index} of {total}',
    queueRemaining: 'Finished: {done} of {total}. You can take a break between Pull Requests and come back through the same link; your progress is remembered.',
    queueNote: 'The time is measured from the moment the Pull Request loads to the moment you make your decision. Press the button when you are ready.',
    queueStart: 'Start review',
    queueContinue: 'Continue review',
    queueInterrupted: 'This Pull Request was opened before and the review was not finished. It will load again, from the start.',
    queueSavedTitle: 'Decision saved',
    queueSavedLead: 'Finished: {done} of {total}. The next Pull Request only starts when you press the button.',
    queueSavedLeadLast: 'You have finished all Pull Requests. Thank you!',
    queueNext: 'Back to the list',
    queueFinish: 'Finish',
    nextStepsTitle: 'Thank you! Your decision has been saved.',
    nextStepsLead: 'You have finished reviewing the pull request. Two short steps remain before this session ends.',
    nextStepsLeadTimedOut: 'The time for reviewing the pull request has run out and your decision was saved automatically. Two short steps remain before this session ends.',
    nextStepsHeading: 'Next steps',
    nextStepsTlxName: 'Workload rating (NASA-TLX)',
    nextStepsTlxDesc: 'You will briefly rate how demanding and effortful the task was.',
    nextStepsSurveyName: 'Short session questionnaire',
    nextStepsSurveyDesc: 'Five short questions about how this session went for you.',
    nextStepsDuration: 'Both steps together take no more than 5 minutes.',
    nextStepsContinue: 'Continue to the workload rating',
    nextStepsLeadIntro: 'You have finished the introductory review. One short scale remains, and then the actual part of the study begins.',
    nextStepsDurationIntro: 'It takes only a few minutes.',

    loadRepoContext: 'Load repository context',
    repoContextLoading: 'Loading context…',
    repoContextLoaded: 'Repository context loaded',
    repoContextError: 'Error loading repository context.',

    prDescription: 'PR Description',
    prDescriptionEmpty: 'This PR has no description.',

    modeLabel: 'Review mode',
    modeAiTitle: 'AI Mode',
    modeAiDesc: 'Ask the AI assistant questions about the PR in real time',
    modeReportTitle: 'Wiki Mode',
    modeReportDesc: 'Get a detailed written report about the PR, without chat',

    reportLoading: 'Generating detailed report for this PR…',
    reportRetry: 'Try again',
    reportError: 'Error generating the report.',
    searchPlaceholder: 'Search documentation…',
    searchNoMatches: 'No matches',

    finishModalTitle: 'Finish review',
    finishModalCommentLabel: 'Comment about this Pull Request',
    finishModalCommentPlaceholder: 'Enter your comment about this Pull Request…',
    finishModalHint: 'Enter a comment to continue.',
    finishModalAccept: 'Accept',
    finishModalReject: 'Reject',
    decisionError: 'Error saving decision. Please try again.',

    summary: 'Summary',
    showFullDescription: 'Show full description →',

    quoteToChat: '💬 Quote to chat',

    studyParticipantLabel: 'Participant ID',
    studyParticipantPlaceholder: 'e.g. 001',
    studyParticipantRequired: 'Enter your Participant ID',
    studyParticipantNotFound: 'No participant found with this ID.',
    studyPersonalLinkRequired: 'This participant can only be accessed via the personal link you were sent.',
    studyLinkInvalid: 'This link is invalid or has expired. Contact the researcher for a new one.',
    studyAllDone: 'All sessions for this participant are finished. Thank you for participating!',
    studyLogin: 'Log in',
    studySessionLabel: 'Session',
    studyConsentRequiredTitle: 'Consent to participate is required',
    studyConsentRequiredText: "Before continuing, you need to give consent to participate in the research and (if you haven't yet) complete the REI-40 and Big Five questionnaires you received by email.",
    studyGoToConsent: 'Go to the consent form',
    studyBaselineRequiredTitle: 'Waiting for the instrument setup',
    studyBaselineRequiredText: "Your researcher needs to finish the instrument setup before your first experimental session. Please check with your researcher and try again once they confirm it.",
    studyWaitingTitle: 'Please wait for the researcher',
    studyWaitingText: 'The researcher has not opened this session yet. Let them know when you are ready.',
    studyWaitingUnlock: 'The session can be opened after {time}.',
    studyReviewWaitingTitle: 'The measurement is finished',
    studyReviewWaitingText: 'Please wait for the researcher. The task only starts when they let you begin, and this page will open by itself.',
    deviceFit: {
      title: 'Fitting the device',
      intro: 'Look through all four steps, then try it yourself with the researcher\'s help. The researcher has already moistened the sensors and switched the device on.',
      legend: 'sensor (touches the head)',
      steps: [
        { title: 'Pull it on gently', body: 'Slowly slide it over your head. The housing marked EMOTIV sits above and behind your left ear.' },
        { title: 'Behind the left ear, on the skin', body: 'Move the hair aside. The black part must lie flat on the skin behind the ear, with light pressure. Bend it slightly if needed.' },
        { title: 'Forehead: three fingers above the eyebrows', body: 'Place the front arm so the sensors sit on the forehead, about three fingers above the eyebrows.' },
        { title: 'Rear arm over the crown', body: 'Move the shorter arm back and forth a few times through the hair, so the sensor reaches the scalp.' }
      ],
      nextTitle: 'What comes next',
      nextText: 'When the device is on, press the button below. The next page checks the signal: when all electrodes are green you are ready. If one is not, hold that sensor gently pressed for a few seconds or move it through the hair. If it is still not green, call the researcher.',
      continue: 'The device is on, continue'
    },
    signalCheck: {
      title: 'Signal check',
      intro: 'The researcher is fitting the device on your head. Stay still while the signal settles. The measurement only starts once the researcher confirms the signal is good.',
      contactTitle: 'Electrode contact',
      contactHint: 'How well each electrode touches the head.',
      eegTitle: 'EEG signal quality',
      eegHint: 'How good the recorded signal is.',
      good: 'good',
      fair: 'fair',
      poor: 'poor',
      unknown: 'unknown',
      overall: 'Overall',
      noDevice: 'The device is not connected. Please tell the researcher.',
      noSignal: 'No signal. Check that the device is on and on the head.',
      continue: 'Continue',
      continueHint: 'The researcher presses this button once the signal is stable.',
      headLabel: 'Electrode positions on the head',
      error: 'The signal cannot be read right now. Trying again.'
    },
    baseline: {
      title: 'Instrument setup',
      intro: 'Before the task there are five short activities, about {duration} minutes in total. Follow the instructions on the screen and stay still, without moving your head.',
      introNote: 'The activities follow one another by themselves. One sound signal marks the end of one activity and the start of the next, so you do not need to click anything.',
      begin: 'Start the measurement',
      phaseOf: 'Activity {n} of {total}',
      start: 'Start',
      secondsLeft: 'time left: {s} s',
      next: 'Next activity',
      finishing: 'Finishing…',
      doneTitle: 'The starting measurement is finished',
      doneText: 'Thank you. The task comes next.',
      continue: 'Continue to the task',
      error: 'Something went wrong. Please tell the researcher.',
      retry: 'Try again',
      loading: 'Loading…',
      eegMissing: 'The EEG device is not connected, so the measurement cannot start. Please tell the researcher. The button unlocks as soon as the device connects.',
      closedEyesHint: 'When you hear the signal, open your eyes. The next activity starts right away.',
      readingLabel: 'Read the text silently:',
      typingPlaceholder: 'Type here…',
      readingText: 'Serbia has a rich history that begins in prehistory. Its territory is home to Lepenski Vir and Vinča, cultural sites that are among the oldest in Europe. In antiquity these lands were settled by Illyrian, Thracian and Celtic tribes and were then taken by the Roman Empire. As many as seventeen Roman emperors were born on the territory of present-day Serbia, among them Constantine the Great, born in Niš. The Serbs settled in the Balkans in the sixth and seventh centuries. In the Middle Ages an independent principality arose, then a kingdom, and under Emperor Dušan in the fourteenth century an empire that stretched from the Danube to the Aegean Sea. Dušan\'s Code, enacted in 1349, is counted among the most important legal monuments of that age. After the Battle of Kosovo in 1389 the country gradually came under Ottoman rule, and Smederevo fell in 1459 as the last capital. The First Serbian Uprising, led in 1804 by Karađorđe Petrović, and the Second Serbian Uprising, in 1815 under Miloš Obrenović, led to the restoration of the Serbian state. The Congress of Berlin recognised the independence of the principality in 1878, and a kingdom was proclaimed in 1882. After the First World War Serbia became part of the Kingdom of Serbs, Croats and Slovenes, which later became Yugoslavia. During the 1990s Yugoslavia broke apart, and in 2006 Serbia became a fully independent state again.',
      typingText: 'According to the 2022 census, Serbia had about 6.6 million inhabitants, not counting Kosovo and Metohija. The largest city is Belgrade, home to about 1.7 million people, a quarter of the country\'s population. After Belgrade the largest cities are Novi Sad, Niš and Kragujevac. The population has been shrinking for several decades because of a low birth rate and the emigration of young people, and the average age is about 44. Most of the population are Serbs, and the most numerous minorities are Hungarians, Roma and Bosniaks. Besides Serbian, Hungarian, Slovak, Romanian, Rusyn and Croatian are officially used in some municipalities. Most citizens belong to the Serbian Orthodox Church, and the religious communities also include Catholics, Muslims and Protestants.',
      readingText2: 'Serbia lies in south-eastern Europe, where the Pannonian Plain meets the Balkan Peninsula. Without Kosovo and Metohija it covers an area of about 77,500 square kilometres. In the north it borders Hungary, in the east Romania and Bulgaria, in the south North Macedonia, and in the west Croatia, Bosnia and Herzegovina and Montenegro. The northern part of the country, Vojvodina, is a flat region of fertile soil, while the central and southern parts are mostly hilly and mountainous. The highest peak is Midžor in the Stara Planina range, 2,169 metres high, and other well-known mountains are Kopaonik, Tara and Zlatibor. Large rivers flow through Serbia. The Danube runs for about 588 kilometres through the country, and on its way passes through the Đerdap Gorge, one of the largest river gorges in Europe. The Sava flows into the Danube at Belgrade, while the Tisa runs through Vojvodina and joins the Danube near Titel. The Great Morava, formed by the merging of the West and South Morava, flows through the centre of the country. The largest cities grew up along the rivers: Belgrade at the confluence of the Sava and the Danube, Novi Sad on the Danube, and Niš on the Nišava. The climate is temperate continental, with warm summers and cold winters, and there is more precipitation in the mountains than on the plain. The country also has several national parks, among them Đerdap, Tara, Kopaonik and Fruška Gora.',
      typingText2: 'The Serbian language is written in two scripts, Cyrillic and Latin, and under the Constitution Cyrillic is the official script. In 1961 Ivo Andrić received the Nobel Prize in Literature, and his best-known novel is The Bridge on the Drina. Nikola Tesla, the famous inventor and engineer, was of Serbian origin. The Slava, a family feast dedicated to a patron saint, is on the UNESCO list of intangible cultural heritage, as are the kolo dance and singing to the gusle. Every year the Guča trumpet festival takes place, and in Novi Sad the Exit festival, which began in 2000. Among the favourite dishes are sarma, beans and ćevapi, and the traditional drink is rakija. Every year the Belgrade Book Fair is also held.',
      phases: {
        EYES_OPEN: { title: 'Eyes open', instruction: 'Look at the cross in the middle of the screen and stay relaxed and still.' },
        EYES_CLOSED: { title: 'Eyes closed', instruction: 'Close your eyes and stay relaxed and still. When you hear the signal, open your eyes.' },
        REST: { title: 'Pause', instruction: 'Relax. You do not have to do anything, just look calmly at the screen.' },
        READING: { title: 'Silent reading', instruction: 'Read the text to yourself, not aloud.' },
        TYPING: { title: 'Typing a text', instruction: 'Type the text shown into the field below.' }
      }
    },
    studyTimerExpiredComment: 'The review time has expired - submitted automatically.',
    studyTimerLabel: 'Time left',
    tour: {
      next: 'Next →',
      back: '← Back',
      skip: 'Skip tour',
      done: 'Got it, let me try it myself',
      welcomeTitle: 'Welcome to BeyondAI',
      welcomeTitleNeutral: 'Welcome',
      welcomeBody: 'This short guide will walk you through every part of the app you\'ll use while reviewing a Pull Request. Click "Next" to continue, or "Skip tour" to explore on your own right away.',
      fileListTitle: 'Changed files list',
      fileListBody: 'Here you see every file this Pull Request changes. Click a file to open its changes (diff) in the middle panel.',
      summaryTitle: 'PR summary',
      summaryBody: 'A short automatic summary of the Pull Request. Clicking "Show full description" opens the full description the PR author wrote.',
      diffTitle: 'Viewing changes (diff)',
      diffBody: 'Green lines were added, red lines were removed. This is where you read exactly what changed in the file you selected.',
      quoteTitle: 'Quoting code into the chat',
      quoteBody: 'If you select part of the code with your mouse, a "Quote to chat" button appears - letting you ask the AI assistant specifically about that line or block of code.',
      chatTitle: 'Chat with the AI assistant',
      chatBody: 'Here you ask the AI assistant questions about the Pull Request - in free text, or by clicking one of the suggested quick questions. The assistant answers based on the code and PR description, but never says whether the PR should be approved or rejected - that decision is always yours.',
      reportTitle: 'Technical report',
      reportBody: 'Instead of a chat, here you get a detailed written technical report about the project and the PR. You can search the document using the search field at the top.',
      searchTitle: 'Searching the documentation',
      searchBody: 'Type a term here to find every place it\'s mentioned in the report - the arrows step through the results, and "✕" clears the search.',
      askQuestionTitle: 'Your turn - ask a question',
      askQuestionBody: 'Now try it yourself: type any question about this PR into the field below and send it. Wait for a real answer from the AI assistant, then click "Next" to continue.',
      switchToReportTitle: 'Switching to Wiki Mode',
      switchToReportBody: 'This session is in AI Mode, but in other sessions you may get Wiki Mode. To show it to you live, we\'ll now temporarily switch this panel - instead of a chat, you get a ready-made technical report you can search.',
      switchToAiTitle: 'Switching to AI Mode',
      switchToAiBody: 'This session is in Wiki Mode, but in other sessions you may get AI Mode. To show it to you live, we\'ll now temporarily switch this panel - instead of a report, you ask the assistant questions in real time.',
      decisionBtnTitle: 'Making a decision',
      decisionBtnBody: 'When you\'re ready, this button opens the form for your final decision on the Pull Request.',
      finishModalTitle: 'Decision form - your turn',
      finishModalBody: 'This is the last step. For this exercise, write a short comment (e.g. "Intro") and click "Accept" or "Reject" - either is fine, this is just practice. That will automatically take you to the NASA-TLX questionnaire, where a similar short guide is waiting for you.',
      timerTitle: 'Timer',
      timerBody: 'This is the timer. In a real session it shows how much time you have for the review. In the last minute it turns red. When the time runs out it keeps counting into the minus, but nobody interrupts you: it only helps you keep track of time.',
      timerBodyAuto: 'This is the timer. In a real session it shows how much time you have for the review. In the last minute it turns red, and when the time runs out your decision is submitted automatically.',
      labDocTitle: 'Documentation',
      labDocBody: 'Here is the technical documentation of the project and of this Pull Request, split into sections. Click a section title to open or close it; several sections can be open at the same time.',
      labChatBody: 'Below the documentation is the chat with the AI assistant. You can ask in free text or click one of the suggested quick questions. The assistant answers based on the code and the PR description, but never says whether the PR should be approved or rejected - that decision is always yours. The "Expand" button in the chat header makes it larger when you need more room. In this practice session you do not have to type anything.',
      labSearchBody: 'Type a term here to find every place it is mentioned in the documentation - the arrows step through the results, and "✕" clears the search.',
      labSwitchToAiTitle: 'Switching to AI mode',
      labSwitchToAiBody: 'In some sessions you get an AI assistant next to the documentation. To show it live, we will now switch this panel: the documentation stays, and you also get the "Ask the AI assistant" button that opens a chat.',
    },
  }
};
