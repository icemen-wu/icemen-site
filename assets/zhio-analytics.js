(function (root) {
  'use strict';
  function matchesProductTag(row, tag, from = '', to = '') {
    if (!tag) return true;
    if (tag.scope === 'selling') return sellingTags(row).includes(tag.value);
    return tag.scope === 'review'
      ? (row.reviewSamples || []).some((review) => (review.reviewTags || []).includes(tag.value) && (!from || (review.date && review.date >= from)) && (!to || (review.date && review.date <= to)))
      : [...(row.linkTags || []), ...(row.reviewTags || [])].includes(tag.value);
  }
  function collectReviews(rows, from = '', to = '', tag = '') {
    const unique = new Map();
    rows.forEach((row) => (row.reviewSamples || []).forEach((review) => {
      if ((from && (!review.date || review.date < from)) || (to && (!review.date || review.date > to))) return;
      if (tag && !(review.reviewTags || []).includes(tag)) return;
      const key = review.id || JSON.stringify([review.date, review.stars, review.author, review.city, review.title, review.body, review.seller]);
      if (!unique.has(key)) unique.set(key, { ...review, row });
    }));
    return [...unique.values()];
  }
  function sellingTags(row) {
    const raw = row.analysis?.rawFeatures;
    return [...new Set((Array.isArray(raw) && raw.length ? raw : String(row.analysis?.selling || '').split(/[；;]/)).map((tag) => String(tag).trim()).filter(Boolean))];
  }
  /* ---- 评论标签：与「4. 类目监测」同款规则 ----
     1) 有标题/正文的评论：按德语原文命中主题，一条评论可同时带多个标签
     2) 只有星级没有文字：单列「只评分无评论」
     3) 每个主题再判一次负面表述（用于标签明细里的差评占比与痛点词） */
  const REVIEW_TOPICS = [
    ['质量与耐用', /qualit(?:ä|ae)t|verarbeit|defekt|kaputt|haltbar|verrost\w*|\brost(?:et|ig)?\b|\bbruch\b|gerissen|reißt|ausgebrochen|verzogen|verbogen|zerkratzt|kratzer|schief|krumm/i],
    ['材质与做工', /material|holz\w*|metall|kunststoff|stoff\w*|leder|samt|velour|beschichtung|massiv|mdf|spanplatte|edelstahl|verchromt|pulverbeschichtet/i],
    ['安装与说明', /montage|aufbau|anleitung|zusammenbau|zusammengebaut|aufgebaut|anschrauben|schraub\w*|werkzeug|aufbauzeit|minuten/i],
    ['尺寸与空间', /abmess|\bmaß|\bmaße|breite|länge|laenge|höhe|hoehe|tiefe|\bcm\b|passgenau|passt|platzangebot/i],
    ['外观与设计', /aussehen|aussieht|optik|farbe|farb\w*|design|schön|schick|stil|modern|holzoptik|elegant/i],
    ['价格与性价比', /preis|günstig|guenstig|teuer|geld|preis[- ]?leistung|wertig|billig/i],
    ['物流与包装', /liefer|versand|verpack|transport|paket|dhl|hermes|zustell|spedition|beschädigt angekommen/i],
    ['收纳与容量', /stauraum|fächer|faecher|schublad|regal\w*|kapazität|kapazitaet|verstau|aufbewahr|geräumig|viel platz/i],
    ['稳定性与承重', /(?<!in)stabil|standfest|belastbar|tragkraft|traglast|belastung|kippt|wackelt|schwankt|hält bombe|hält was/i],
    ['清洁与维护', /reinigen|reinigung|pflege|abwisch|abwaschbar|waschbar|fleck\w*|staub\w*|sauber/i],
    ['功能与使用', /funktion|funktioniert|benutz|nutz\w*|praktisch|handhab|einfach zu|komfort|bequem|alltag/i],
    ['售后与客服', /service|kundendienst|reklam|retour|rücksend|ruecksend|garantie|ersatz|kontakt|antwort/i],
    ['气味与材质安全', /geruch|riecht|gestank|chemisch|schadstoff|giftig|ausdünst/i]
  ];
  const NEGATIVE_PATTERN = /\b(?:schlecht\w*|defekt|kaputt|enttäusch\w*|problem\w*|mangel\w*|mängel|macken|fehler\w*|fehlproduktion\w*|zu teuer|bricht|gerissen|rost\w*|kratzer\w*|zerkratzt|verschrammt|verzogen|verbogen|eingedellt|dell\w*|abgeplatzt|verzerrt|falsch\w*|wackel\w*|quietsch\w*|knarr\w*|klemmt|fehlt|fehlende|stinkt|riecht (?:stark|unangenehm|chemisch)|fleck\w*|unzufrieden|unding|schadhaft|schief|hohl\w*|instabil)\b|\bnicht\s+(?:gut|schön|schick|stabil|zufrieden|empfehlenswert|empfehlen|in Ordnung|ok)\b/i;
  const POSITIVE_PATTERN = /\b(?:gut|sehr gut|super|toll|perfekt|schön|zufrieden|empfehl\w*|(?<!in)stabil|robust|praktisch|einfach|prima|top|klasse)\b/i;
  const DEFECT_TOKEN = 'wackel\\w*|quietsch\\w*|knarr\\w*|klemmt|rost\\w*|kratzer\\w*|zerkratzt|defekt|kaputt|problem\\w*|mängel|mangel\\w*|macken|fehler|bricht|gerissen|verzogen|verbogen|fleck\\w*|stinkt';
  const NEGATION_TOKEN = 'nicht|nichts|kein(?:e|en|er|es|em)?|ohne';
  function stripNegations(text) {
    return text
      .replace(/rostfrei|rostet nicht|kein(?:e)? rost/gi, ' ')
      .replace(/(?:kein(?:e|en|er|es)?|ohne)\s+(?:Problem\w*|Macken|Mängel|Fehler|Kratzer)/gi, ' ')
      .replace(/problemlos/gi, ' ')
      .replace(/nicht\s+(?:nur|schlecht)/gi, ' ')
      .replace(new RegExp(`(?:${DEFECT_TOKEN})[^.!?;]{0,24}?(?:${NEGATION_TOKEN})`, 'gi'), ' ')
      .replace(new RegExp(`(?:${NEGATION_TOKEN})\\s+[^.!?;]{0,24}?(?:${DEFECT_TOKEN})`, 'gi'), ' ');
  }
  const DEFECT_WORDS = ['Kratzer', 'Rost', 'verzogen', 'verbogen', 'gerissen', 'gebrochen', 'wackelt', 'quietscht', 'knarrt', 'klemmt', 'fehlt', 'fehlende Teile', 'Bohrungen', 'schief', 'stinkt', 'Flecken', 'splittert', 'hält nicht', 'zu dünn', 'Bruch'];
  function reviewText(review) { return [review.title, review.body].map((value) => String(value || '').trim()).filter(Boolean).join('. '); }
  function reviewTopics(review) {
    if (!hasText(review)) return [];
    const text = reviewText(review);
    const clauses = text.split(/(?<=[.!?;,])\s+|\s+(?:aber|jedoch|allerdings)\s+/i);
    const hits = [];
    REVIEW_TOPICS.forEach(([topic, pattern]) => {
      if (!pattern.test(text)) return;
      const index = Math.max(0, clauses.findIndex((item) => pattern.test(item)));
      const window = stripNegations([clauses[index] || text, clauses[index + 1] || ''].join(' '));
      const lowStar = Number(review.stars) >= 1 && Number(review.stars) <= 2;
      const negative = NEGATIVE_PATTERN.test(window) || (lowStar && !POSITIVE_PATTERN.test(window));
      hits.push({ topic, negative, section: (clauses[index] || text).slice(0, 160) });
    });
    return hits;
  }
  /* 具体点标签：把 13 个主题再落到「哪里好 / 哪里不好」，差评指到部件与故障现象，好评指到具体优点
     字段：[所属主题, kind, 标签名, 德语匹配正则] */
  const NEG_PREFIX = '中差评·';
  const POS_PREFIX = '好评·';
  const REVIEW_ASPECTS = [
    ['质量与耐用', 'neg', '表面凹凸不平', /oberfläche[^.!?]{0,16}(?:uneben|rau|fleckig)|platte[^.!?]{0,16}(?:uneben|durchgebogen|wellt)|hohles holz|innen hohl/i],
    ['质量与耐用', 'neg', '卡扣锁不住', /rastet nicht|einrasten[^.!?]{0,12}(?:nicht|nicht richtig)|klickt nicht|arretier\w*[^.!?]{0,12}(?:nicht|defekt)/i],
    ['质量与耐用', 'neg', '部件配合不上', /passt nicht (?:zusammen|zueinander|ineinander)|stangen? passen nicht|zwischenteile?[^.!?]{0,16}zu kurz|zu kurz[^.!?]{0,12}(?:teil|stange|platte)|fehlstellung/i],
    ['质量与耐用', 'neg', '用不久就坏', /nach (?:kurzer|einiger) zeit|nach \w+ monaten?[^.!?]{0,20}(?:kaputt|defekt|gebrochen)|hält nicht lange|nicht langlebig|qualität[^.!?]{0,20}(?:schlecht|mangelhaft|enttäuschend)/i],
    ['质量与耐用', 'neg', '漆面划痕', /kratzer|zerkratzt|verschrammt|abgeplatzt|abblätter|lackschaden|lack (?:ab|weg)/i],
    ['质量与耐用', 'neg', '板材变形开裂', /verzogen|verbogen|gerissen|reißt|\briss\b|aufgequollen|wellt sich/i],
    ['质量与耐用', 'neg', '焊点开裂', /schwei(?:ß|ss)naht|schwei(?:ß|ss)stelle|naht aufgeplatzt|ausgebrochen/i],
    ['质量与耐用', 'neg', '断裂散架', /gebrochen|abgebrochen|durchgebrochen|\bbruch\b|bricht|auseinandergefallen|auseinander gefallen/i],
    ['质量与耐用', 'neg', '螺丝松动', /schrauben? (?:locker|lose|gehen auf|lösen)|lockert sich|löst sich|wackelt.*schraube/i],
    ['质量与耐用', 'neg', '生锈', /verrost\w*|\brost(?:et|ig|flecken?)?\b/i],
    ['质量与耐用', 'neg', '承重虚标', /belastbar.*nicht|hält (?:das )?gewicht nicht|tragkraft.*nicht|durchgebogen|durchgesessen/i],
    ['材质与做工', 'neg', '板材太薄', /zu dünn|dünnes (?:blech|material|holz)|labberig|wabbelig/i],
    ['材质与做工', 'neg', '毛刺与锐边', /splitter\w*|\bgrat\b|scharfe kante|kantig.*scharf|unsauber verarbeitet/i],
    ['材质与做工', 'neg', '塑料感廉价', /plastik(?:ig)?|billig verarbeitet|wirkt billig|sieht billig aus/i],
    ['材质与做工', 'neg', '接缝与做工粗糙', /nähte?[^.!?]{0,16}(?:schief|unsauber|offen)|verarbeitung[^.!?]{0,20}(?:schlecht|unsauber|mangelhaft)|spaltmaß|unge­nau verarbeitet/i],
    ['安装与说明', 'neg', '缺件少螺丝', /fehlende? (?:teile|schrauben|dübel)|teile? fehlt|nicht (?:alle )?teile|schrauben fehlen|zu wenig schrauben/i],
    ['安装与说明', 'neg', '孔位不对', /bohrung\w*[^.!?]{0,24}(?:falsch|nicht|zu)|löcher (?:passen|falsch|nicht|zu klein)|vorgebohrt.*(?:falsch|nicht)|löcher nicht/i],
    ['安装与说明', 'neg', '说明书不清', /anleitung\w*[^.!?]{0,24}(?:schlecht|unklar|unverständlich|falsch|fehlt)|keine anleitung|anleitung nur (?:auf )?englisch/i],
    ['安装与说明', 'neg', '安装耗时费力', /stunden[^.!?]{0,16}(?:gebraucht|gedauert)|ewig(?:e)? (?:gedauert|gebraucht)|aufbau[^.!?]{0,16}(?:katastrophe|albtraum)|sehr kompliziert|fummelig|(?:echt|total|richtig) nervig|zu schwer[^.!?]{0,12}(?:aufzubauen|zu montieren)/i],
    ['安装与说明', 'neg', '零件多且乱', /(?:zig|viele|unzählige) einzelteile|teile[^.!?]{0,16}(?:durcheinander|nicht nummeriert|unübersichtlich)/i],
    ['安装与说明', 'neg', '需自备工具', /(?:bohrmaschine|akkuschrauber|bohrer)[^.!?]{0,20}(?:nötig|benötigt|erforderlich)|werkzeug[^.!?]{0,16}(?:nicht dabei|fehlt|musste)/i],
    ['安装与说明', 'neg', '需两人安装', /(?:nur|kaum) (?:zu )?zweit|nur mit (?:zwei|2) personen|zweite person[^.!?]{0,16}(?:nötig|erforderlich)|zu zweit[^.!?]{0,12}(?:aufbauen|montieren) müssen/i],
    ['安装与说明', 'neg', '组装后缝隙大', /zwischenräume|spalt[^.!?]{0,12}(?:groß|sichtbar)|spaltmaße/i],
    ['尺寸与空间', 'neg', '尺寸与页面不符', /größer als|kleiner als|entspricht nicht|nicht wie angegeben|maße stimmen nicht|passt nicht/i],
    ['尺寸与空间', 'neg', '占地过大放不下', /zu (?:groß|breit|tief|hoch) für|passt nicht (?:in|durch|unter)|nimmt viel platz weg/i],
    ['外观与设计', 'neg', '实物与图片不符', /anders (?:als|wie) (?:auf|abgebildet|beschrieben)|nicht wie auf dem bild|bild[^.!?]{0,16}(?:weicht|anders)|farbe[^.!?]{0,16}(?:weicht|anders|stimmt nicht)/i],
    ['外观与设计', 'neg', '色差明显', /andere farbe|farbe nicht wie|farbe (?:ist )?(?:grau|beige) statt/i],
    ['外观与设计', 'neg', '磕碰凹陷', /dellen|eingedellt|beule|stoßkante/i],
    ['价格与性价比', 'neg', '价格偏高', /zu teuer|überteuert|preis nicht wert|für den preis (?:zu|wenig)|kein gutes preis|preis[- ]?leistung[^.!?]{0,16}(?:schlecht|stimmt nicht)/i],
    ['物流与包装', 'neg', '包装破损', /verpackung[^.!?]{0,20}(?:beschädigt|kaputt|offen|zerrissen)|beschädigt angekommen|transportschaden/i],
    ['物流与包装', 'neg', '包装太简陋', /schlecht verpackt|nur in (?:einer|1) (?:karton|folie)|kein schutz|nicht gepolstert|kaum geschützt/i],
    ['物流与包装', 'neg', '物流慢', /lieferung[^.!?]{0,20}(?:dauerte|spät|verzögert|verschoben)|wochen gedauert|zu spät/i],
    ['物流与包装', 'neg', '配送不到位', /nicht (?:bis )?(?:an die )?(?:wohnung|tür|etage) geliefert|nur bis (?:zur )?haustür|spedition[^.!?]{0,16}(?:spät|probleme|nicht)/i],
    ['收纳与容量', 'neg', '容量偏小', /zu klein (?:als|für|geraten)|kleiner als (?:gedacht|erwartet)|zu wenig stauraum|kaum stauraum|wenig stauraum|zu wenig platz (?:für|im|darin)|bietet zu wenig platz/i],
    ['收纳与容量', 'neg', '抽屉浅格子小', /schubladen?[^.!?]{0,16}(?:zu )?(?:klein|flach|schmal)|fächer[^.!?]{0,16}(?:zu )?(?:klein|schmal)|zu flach/i],
    ['稳定性与承重', 'neg', '晃动不稳', /wackel\w*|schwank\w*|kippt|instabil|steht nicht fest/i],
    ['稳定性与承重', 'neg', '一侧不平', /steht schief|eiert|eine seite (?:tiefer|höher)|kippelt|nicht gerade/i],
    ['稳定性与承重', 'neg', '靠墙才稳', /nur (?:an|gegen) der wand|lehnt an der wand|muss an die wand/i],
    ['物流与包装', 'neg', '外箱脏湿', /karton[^.!?]{0,16}(?:nass|schmutzig|offen|beschädigt)|paket[^.!?]{0,12}(?:nass|offen)/i],
    ['物流与包装', 'neg', '配送员乱放', /fahrer[^.!?]{0,16}(?:einfach|weg|unfreundlich)|einfach (?:abgestellt|auf die auffahrt)|vor die tür gelegt/i],
    ['价格与性价比', 'neg', '刚买就降价', /preis[^.!?]{0,16}(?:gesenkt|gefallen)|kurz danach[^.!?]{0,12}günstiger|nun billiger/i],
    ['清洁与维护', 'neg', '难清洁', /schwer zu reinigen|kaum zu reinigen|reinigung[^.!?]{0,20}(?:schwierig|umständlich|schlecht)|setzt (?:staub|schmutz) an|flecken[^.!?]{0,20}(?:nicht|schwer)/i],
    ['功能与使用', 'neg', '抽屉柜门不顺', /schublade[^.!?]{0,16}(?:klemmt|hakt|schwer)|tür[^.!?]{0,16}(?:klemmt|schließt nicht)|scharnier|rollen[^.!?]{0,16}(?:klemmen|schwer)/i],
    ['功能与使用', 'neg', '功能失效卡顿', /funktioniert nicht|geht nicht|defekt nach|klemmt|hakt/i],
    ['售后与客服', 'neg', '客服不回复', /keine antwort|reagiert nicht|nicht gemeldet|melden[^.!?]{0,20}(?:erfolglos|ignoriert)/i],
    ['售后与客服', 'neg', '客服态度差', /unfreundlich|arrogant|ignoriert|patzig|abweisend/i],
    ['售后与客服', 'neg', '退换麻烦', /rücksendung[^.!?]{0,20}(?:schwierig|umständlich)|reklamation[^.!?]{0,20}(?:abgelehnt|schwierig)|retoure[^.!?]{0,20}(?:schwierig|problematisch)/i],
    ['售后与客服', 'neg', '退款补件慢', /(?:rückzahlung|erstattung|ersatzteil|ersatz)[^.!?]{0,24}(?:dauert|nicht|langsam|nie)|retoure[^.!?]{0,16}dauert/i],
    ['气味与材质安全', 'neg', '异味重', /stinkt|starker geruch|chemisch|riecht[^.!?]{0,16}(?:stark|unangenehm|chemisch)/i],
    ['气味与材质安全', 'neg', '材质安全存疑', /formaldehyd|schadstoff|giftig|ausdünst|gesundheitlich bedenklich/i],
    ['安装与说明', 'pos', '安装简单', /aufbau[^.!?]{0,14}(?:okay|ok|problemlos|unkompliziert|gut|super)|montage[^.!?]{0,14}(?:einfach|gut|problemlos|okay|super)|einfach(?:e)? montage/i],
    ['价格与性价比', 'pos', '物有所值', /preis[^.!?]{0,14}(?:gerechtfertigt|angemessen)|sein geld wert|für das geld (?:gut|top|super)|preis stimmt/i],
    ['收纳与容量', 'pos', '省地方', /platzsparend|nutzt den platz|kompakt[^.!?]{0,12}(?:und|aber)|braucht wenig platz|nimmt (?:nicht viel|wenig) platz/i],
    ['功能与使用', 'pos', '轻便好搬', /leicht(?:gewichtig)?[^.!?]{0,12}(?:zu tragen|zu bewegen|gebaut)|nicht schwer|sehr leicht/i],
    ['质量与耐用', 'pos', '质量满意', /gute qualität|qualität[^.!?]{0,14}(?:gut|top|super|stimmt|überzeugt)/i],
    ['稳定性与承重', 'pos', '稳固不晃', /(?<!in)sehr stabil|super stabil|(?<!in)stabil und|steht (?:bomben)?fest|wackelt nicht|kein wackeln|robust|solide(?:r)? stand/i],
    ['稳定性与承重', 'pos', '承重强', /hält (?:viel|einiges|was aus)|sehr belastbar|hohe tragkraft|belastbar bis|trägt viel/i],
    ['质量与耐用', 'pos', '做工精细', /gut verarbeitet|sauber verarbeitet|solide verarbeitung|hochwertig verarbeitet|keine (?:kratzer|macken|schäden)/i],
    ['质量与耐用', 'pos', '结实耐用', /langlebig|hält (?:schon )?(?:jahre|lange)|sehr haltbar|robust(?:e)? qualität/i],
    ['材质与做工', 'pos', '材质扎实', /hochwertiges material|massiv(?:holz|e)?|echtes holz|edelstahl|(?<!in)stabil(?:es)? metall|wertige? material/i],
    ['安装与说明', 'pos', '安装省事', /(?:in|nach|ca\.?|circa)\s*\d{1,2}\s*min|minuten[^.!?]{0,12}(?:aufgebaut|fertig|montiert)|schnell(?:er)? (?:aufgebaut|montiert|zusammengebaut)|einfach(?:e|er|es)? (?:aufbau|montage|aufzubauen|zusammenzubauen|zusammenbau)|aufbau[^.!?]{0,12}(?:einfach|schnell|unkompliziert|easy)|klicksystem|stecksystem|steck(?:en|te)|aufgeklappt/i],
    ['安装与说明', 'pos', '无需工具', /ohne (?:zusätzliches )?werkzeug|werkzeuglos|kein werkzeug (?:nötig|nötig|erforderlich)/i],
    ['安装与说明', 'pos', '说明书清楚', /anleitung[^.!?]{0,20}(?:gut|klar|verständlich|einfach|super)/i],
    ['收纳与容量', 'pos', '收纳能装', /viel stauraum|geräumig|viel platz|passt viel|reichlich platz|bietet viel platz/i],
    ['收纳与容量', 'pos', '分区合理', /fächer[^.!?]{0,16}(?:praktisch|gut|übersichtlich)|gut (?:aufgeteilt|organisiert)|übersichtlich/i],
    ['外观与设计', 'pos', '外观好看', /schick|wunderschön|sehr schön|sieht[^.!?]{0,16}(?:gut|schön|edel|hochwertig|klasse|toll|super|nett) aus|tolle? (?:farbe|optik|design)|farbe[^.!?]{0,12}(?:toll|super|schön|gefällt)|schöne?s? (?:optik|design|farbe)|optisch (?:schön|sehr|täuscht)|edles design|modern(?:es)? design/i],
    ['外观与设计', 'pos', '与图片一致', /wie (?:auf|abgebildet|beschrieben)|genau wie beschrieben|entspricht (?:der )?beschreibung/i],
    ['尺寸与空间', 'pos', '尺寸合适', /passt (?:perfekt|genau|super|ideal)|genau richtig|ideale? (?:größe|maße)|perfekte größe|richtige größe/i],
    ['价格与性价比', 'pos', '价格划算', /preis[- ]?leistung|günstig|preiswert|für den preis|gutes preis|billiger als/i],
    ['物流与包装', 'pos', '物流快', /schnelle? (?:lieferung|versand)|schnell geliefert|superschnell|pünktlich|zügig(?:e)? (?:lieferung|geliefert)/i],
    ['物流与包装', 'pos', '包装完好', /gut verpackt|sicher verpackt|keine schäden|top verpackt|unversehrt/i],
    ['售后与客服', 'pos', '客服给力', /freundlich|schnelle antwort|guter service|hilfsbereit|super service|entgegenkommend|kümmern sich/i],
    ['清洁与维护', 'pos', '易清洁', /leicht zu reinigen|abwischbar|pflegeleicht|einfach zu reinigen/i],
    ['功能与使用', 'pos', '使用方便', /praktisch|einfach zu (?:bedienen|nutzen|handhaben)|handlich|sehr bequem|bequem(?:e)? nutzung/i],
    ['功能与使用', 'pos', '可调可伸缩', /höhenverstellbar|ausziehbar|verstellbar|flexibel(?:e)? (?:aufbau|nutzung)|erweiterbar/i],
    ['功能与使用', 'pos', '带轮好移动', /rollen[^.!?]{0,16}(?:leicht|gut|super)|leicht(?:gängig)?(?:e)? rollen|fahrbar|rollbar|leicht zu (?:bewegen|schieben)/i]
  ];
  const POS_TOKEN = '(?<!in)stabil|robust|schön|schick|gut|praktisch|einfach|fest|gerade|solide';
  function stripPositiveNegations(text) {
    return text
      .replace(/nicht schwer|nicht kompliziert|ohne mühe|nicht nervig|kaum aufwand/gi, ' ')
      .replace(new RegExp(`(?:nicht|nichts|kaum|kein(?:e|en|er|es|em)?)\\s+[^.!?;]{0,18}?(?:${POS_TOKEN})`, 'gi'), ' ')
      .replace(new RegExp(`(?:${POS_TOKEN})\\s+[^.!?;]{0,12}?(?:nicht|nichts|kaum)`, 'gi'), ' ');
  }
  /* ---- 句级打标 ----
     一条评论被切句，标签必须由「同一句里的一句评价」支撑，而不是全文抓到某个词就贴：
     1) 差评点要求该句是负面句（有明确缺陷名词，或有负面词且没有正面词）且规则词在同一句；
     2) 好评点要求该句是正面句（有正面词、且没有未被否定的缺陷名词）；
     3) 引用他人评价、假设句、条件句整句跳过；
     4) 最后用星级给整条定调：1–2 星只留「没毛病」式好评，4–5 星的中差评点要求明确缺陷且最多 1 条 */
  const DEFECT_NOUN = /\b(?:kratzer|zerkratzt|defekt\w*|kaputt|verrost\w*|rost(?:et|ig)?|gebrochen|abgebrochen|durchgebrochen|bruch|gerissen|riss|verzogen|verbogen|delle\w*|schief|fehlt|fehlende\w*|löcher|loch|schaden|beschädigt|mangel\w*|fehler)\b/i;
  const NEGATION_STOP = /\b(?:kein(?:e|en|er|es|em)?|nicht|ohne|kaum|nichts)\b/i;
  /* 转折连词处再切子句：「keine Probleme, aber die Stange war verbogen」只在后半句算负面 */
  const CLAUSE_SPLIT = /\b(?:aber|sondern|jedoch|allerdings|trotzdem)\b/i;
  /* 弱化修饰：4–5 星里「etwas verzogen」「nur ein paar kleine Kratzer」属于能接受的小瑕疵，不贴差评标签 */
  const SOFTEN = /\b(?:etwas|leicht|minimal|klein\w*|kaum|vernachlässigbar|nur (?:ein )?(?:paar|wenige?)|nicht schlimm|nicht so schlimm|halb so wild)\b/i;
  const QUOTE_SKIP = /(?:andere[rn]?|viele|manche) (?:sagen|schreiben|berichten|bewerten)|laut (?:anderen|bewertungen|rezensionen)|in (?:anderen|vielen) bewertungen|angeblich|hätte .{0,20}sein können|könnte .{0,12}sein|falls (?:mal|es)|wenn (?:mal|es)[^.!?]{0,24}(?:kaputt|defekt)/i;
  const SENTENCE_RE = /[^.!?;\n]+[.!?;]?/g;
  const MAX_PER_SIDE = 3;
  function sentenceSpans(text) {
    const spans = [];
    SENTENCE_RE.lastIndex = 0;
    let match;
    while ((match = SENTENCE_RE.exec(text))) {
      if (!match[0].trim()) continue;
      spans.push({ start: match.index, end: match.index + match[0].length, text: match[0].trim() });
    }
    return spans;
  }
  function firstHitIndex(pattern, text) {
    const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
    const match = re.exec(text);
    return match ? match.index : -1;
  }
  function sentenceAt(spans, index) {
    return spans.find((span) => index >= span.start && index < span.end) || null;
  }
  /* 命中位置落在哪个子句：转折词前的肯定句不会污染转折后的抱怨 */
  function clauseAt(spans, index) {
    const span = sentenceAt(spans, index);
    if (!span) return null;
    const local = index - span.start;
    const re = new RegExp(CLAUSE_SPLIT.source, 'gi');
    const cuts = [];
    let match;
    while ((match = re.exec(span.text))) cuts.push([match.index, match.index + match[0].length]);
    if (!cuts.length) return { sentence: span.text, clause: span.text };
    const bounds = [];
    let start = 0;
    cuts.forEach(([cutStart, cutEnd]) => { bounds.push([start, cutStart]); start = cutEnd; });
    bounds.push([start, span.text.length]);
    const hit = bounds.find(([from, to]) => local >= from && local < to);
    return { sentence: span.text, clause: hit ? span.text.slice(hit[0], hit[1]).trim() : span.text };
  }
  function reviewAspects(review) {
    if (!hasText(review)) return [];
    const text = reviewText(review);
    const spans = sentenceSpans(text);
    const highStar = Number(review.stars) >= 4;
    const hits = [];
    REVIEW_ASPECTS.forEach(([topic, kind, label, pattern]) => {
      const index = firstHitIndex(pattern, text);
      if (index < 0) return;
      const at = clauseAt(spans, index);
      if (!at || QUOTE_SKIP.test(at.sentence)) return;
      const clause = at.clause;
      // 否定框架必须在删否定之前的原句上判，否则 "keine Mängel wie Kratzer" 会被删成 "Kratzer"
      const negativeFrame = NEGATION_STOP.test(clause);
      const negClauseText = stripNegations(clause);
      const posClauseText = stripPositiveNegations(negClauseText);
      const defect = !negativeFrame && DEFECT_NOUN.test(negClauseText);
      const negativeWord = NEGATIVE_PATTERN.test(negClauseText);
      const positiveWord = POSITIVE_PATTERN.test(posClauseText);
      if (kind === 'neg') {
        // 「keine Kratzer」「noch keine Probleme」这类否定框架不产出差评点
        if (negativeFrame) return;
        if (!(defect || (negativeWord && !positiveWord))) return;
        // 高星评论里的轻微瑕疵不算问题，避免「5 星 · 中差评·漆面划痕」满榜
        if (highStar && SOFTEN.test(clause)) return;
        if (!pattern.test(negClauseText)) return;
      } else {
        if (defect || !positiveWord) return;
        if (!pattern.test(posClauseText)) return;
      }
      hits.push({ topic, kind, label, defect, negativeFrame, sentence: clause.slice(0, 140) });
    });
    return hits.filter((item, index) => hits.findIndex((other) => other.label === item.label) === index);
  }
  /* 兜底：说不出具体故障时，至少指到出问题的部件 */
  const PART_WORDS = [
    ['脚轮', /rollen|räder|rad\b/i, '功能与使用'],
    ['抽屉', /schublade/i, '功能与使用'],
    ['柜门铰链', /tür\b|türen|scharnier/i, '功能与使用'],
    ['螺丝孔位', /schraube|dübel|bohrung|löcher/i, '安装与说明'],
    ['杆件', /stange|strebe|holm/i, '稳定性与承重'],
    ['框架', /gestell|rahmen/i, '稳定性与承重'],
    ['板面', /platte|bodenbrett|regalboden/i, '质量与耐用'],
    ['层板', /regalböden|fachböden|böden/i, '收纳与容量'],
    ['布面坐垫', /bezug|polster|stoff\b|sitzfläche/i, '材质与做工']
  ];
  function partLabel(review) {
    const text = reviewText(review);
    const hit = PART_WORDS.find(([, pattern]) => pattern.test(text));
    return hit ? hit : null;
  }
  function reviewMood(review, aspects) {
    const stars = Number(review.stars);
    if (stars >= 1 && stars <= 2) return 'neg';
    if (stars >= 4) return 'pos';
    const neg = aspects.filter((item) => item.kind === 'neg').length;
    const pos = aspects.filter((item) => item.kind === 'pos').length;
    if (neg > pos) return 'neg';
    if (pos > neg) return 'pos';
    return 'neutral';
  }
  function reviewTagList(review, topics) {
    if (!hasText(review)) return ['只评分无评论'];
    const resolved = topics || reviewTopics(review);
    const aspects = reviewAspects(review, resolved);
    const mood = reviewMood(review, aspects);
    let negHits = aspects.filter((item) => item.kind === 'neg');
    let posHits = aspects.filter((item) => item.kind === 'pos');
    if (mood === 'neg') {
      // 1–3 星只要有一句在抱怨，就不再给好评点：低星里顺口夸的那半句是最容易误标的
      posHits = [];
      negHits = negHits.slice(0, MAX_PER_SIDE);
    } else if (mood === 'pos') {
      // 4–5 星：中差评点必须是有明确缺陷名词的那一句，且最多 1 条
      negHits = negHits.filter((item) => item.defect).slice(0, 1);
      posHits = posHits.slice(0, MAX_PER_SIDE);
    } else {
      negHits = negHits.slice(0, 2);
      posHits = posHits.slice(0, 2);
    }
    const labels = [
      ...negHits.map((item) => NEG_PREFIX + item.label),
      ...posHits.map((item) => POS_PREFIX + item.label)
    ];
    if (!labels.length) {
      // 整条都说不出具体点：差评退到部件，其余才退回主题泛称，且只给 1 个
      const side = mood === 'neg' ? resolved.find((item) => item.negative) : resolved.find((item) => !item.negative);
      if (side) {
        const part = mood === 'neg' ? partLabel(review) : null;
        labels.push((mood === 'neg' ? NEG_PREFIX : POS_PREFIX) + (part ? `${part[0]}故障` : side.topic));
      }
    }
    if (!labels.length) return ['未归类主题'];
    return [...new Set(labels)];
  }
  function normalizeReviewTags(reviews) {
    let tagged = 0;
    reviews.forEach((review) => {
      if (!hasText(review)) { review.reviewTopics = []; review.reviewAspects = []; review.reviewTags = ['只评分无评论']; return; }
      const topics = reviewTopics(review);
      review.reviewTopics = topics;
      // 只留打标必需字段，句子证据不写回，避免内存与序列化体积膨胀
      review.reviewAspects = reviewAspects(review, topics).map((item) => ({ topic: item.topic, kind: item.kind, label: item.label }));
      review.reviewTags = reviewTagList(review, topics);
      tagged += 1;
    });
    return { total: reviews.length, tagged };
  }
  function tagKind(label) {
    if (String(label).startsWith(NEG_PREFIX)) return 'neg';
    if (String(label).startsWith(POS_PREFIX)) return 'pos';
    if (label === '只评分无评论') return 'score';
    return 'unknown';
  }
  function displayTag(label) { return String(label).replace(/^(?:中差评|好评)·/, ''); }
  const ASPECT_TOPIC = new Map(REVIEW_ASPECTS.map(([topic, , label]) => [label, topic]));
  PART_WORDS.forEach(([part, , topic]) => ASPECT_TOPIC.set(`${part}故障`, topic));
  const TOPIC_SET = new Set(REVIEW_TOPICS.map(([topic]) => topic));
  function aspectTopic(label) {
    const name = displayTag(label);
    return ASPECT_TOPIC.get(name) || (TOPIC_SET.has(name) ? name : '');
  }
  function commentTags(review) {
    if (!hasText(review)) return ['只评分无评论'];
    // 只信任 normalizeReviewTags 写回的结果（带 reviewAspects 才是新规则产物），旧字段一律重算
    if (Array.isArray(review.reviewTags) && review.reviewTags.length && Array.isArray(review.reviewAspects)) return [...review.reviewTags];
    return reviewTagList(review);
  }
  function countCommentTags(reviews) {
    const counts = new Map();
    reviews.forEach((review) => commentTags(review).forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)));
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'));
  }
  function productReviewSource(row, scope = 'all', from = '', to = '', tag = '') {
    return scope === 'filtered' ? collectReviews([row], from, to, tag) : collectReviews([row]);
  }
  function sortProductRows(rows, key = 'id', direction = 'asc', metricsFor = (row) => productMetrics(row)) {
    const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
    const numeric = ['price', 'reviews', 'rating', 'sales', 'revenue'].includes(key);
    const values = new Map(rows.map((row) => {
      const metrics = ['reviews', 'rating', 'sales', 'revenue'].includes(key) ? metricsFor(row) : null;
      const value = key === 'reviews' ? metrics.count : metrics ? metrics[key]
        : key === 'selling' ? row.analysis?.selling : key === 'brand' ? [row.brand, row.category].filter(Boolean).join(' · ') : row[key];
      return [row, value];
    }));
    return [...rows].sort((a, b) => {
      const av = values.get(a), bv = values.get(b);
      const missing = (v) => v == null || v === '' || (numeric && !Number.isFinite(Number(v)));
      if (missing(av) !== missing(bv)) return missing(av) ? 1 : -1;
      const order = missing(av) ? 0 : numeric ? Number(av) - Number(bv) : collator.compare(String(av), String(bv));
      return order * (direction === 'desc' ? -1 : 1) || collator.compare(String(a.id), String(b.id));
    });
  }
  function periodKey(date, unit) {
    if (unit === 'year') return date.slice(0, 4) + '-01-01';
    if (unit === 'month') return date.slice(0, 7) + '-01';
    if (unit === 'week') {
      const d = new Date(date + 'T00:00:00Z');
      d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
      return d.toISOString().slice(0, 10);
    }
    return date;
  }
  function productMetrics(row, from = '', to = '', tag = '') {
    const scoped = Boolean(from || to || tag);
    if (!scoped) return { count: row.reviewCount, rating: row.rating, sales: row.estimatedSales, revenue: row.salesAmount, scoped };
    const reviews = collectReviews([row], from, to, tag);
    const stars = reviews.map((review) => Number(review.stars)).filter((value) => value >= 1 && value <= 5);
    const count = reviews.length, sales = count * 20;
    return { count, rating: stars.length ? stars.reduce((sum, value) => sum + value, 0) / stars.length : null, sales, revenue: row.price != null && Number.isFinite(Number(row.price)) ? sales * Number(row.price) : null, scoped };
  }
  function aggregate(reviews, unit = 'day', from = '', to = '') {
    const groups = new Map();
    reviews.forEach((review) => {
      if (!review.date || (from && review.date < from) || (to && review.date > to)) return;
      const key = periodKey(review.date, unit);
      const item = groups.get(key) || { date: key, reviews: 0, sales: 0, revenue: 0, unpriced: 0 };
      item.reviews++; item.sales += 20;
      if (review.row.price != null && Number.isFinite(Number(review.row.price))) item.revenue += Number(review.row.price) * 20;
      else item.unpriced++;
      groups.set(key, item);
    });
    if (!groups.size) return [];
    const keys = [...groups.keys()].sort();
    const cursor = new Date(periodKey(from || keys[0], unit) + 'T00:00:00Z');
    const end = periodKey(to || keys[keys.length - 1], unit);
    const list = [];
    while (cursor.toISOString().slice(0, 10) <= end) {
      const key = cursor.toISOString().slice(0, 10);
      list.push(groups.get(key) || { date: key, reviews: 0, sales: 0, revenue: 0, unpriced: 0 });
      if (unit === 'year') cursor.setUTCFullYear(cursor.getUTCFullYear() + 1);
      else if (unit === 'month') cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      else cursor.setUTCDate(cursor.getUTCDate() + (unit === 'week' ? 7 : 1));
    }
    return list;
  }
  function tooltipPosition(x, y, width, height, viewportWidth, viewportHeight) {
    const gap = 16, edge = 8;
    const left = x + gap + width <= viewportWidth - edge ? x + gap : x - width - gap;
    const top = y + gap + height <= viewportHeight - edge ? y + gap : y - height - gap;
    return { left: Math.max(edge, Math.min(left, viewportWidth - width - edge)), top: Math.max(edge, Math.min(top, viewportHeight - height - edge)) };
  }

  /* ---- Multi-condition review scope ---- */
  function hasText(review) { return Boolean(String(review.body || '').trim() || String(review.title || '').trim()); }
  function starBucket(stars) { const value = Number(stars); return value <= 2 ? 'low' : value === 3 ? 'mid' : value >= 4 ? 'high' : ''; }
  function reviewMatches(review, scope = {}) {
    if (scope.from && (!review.date || review.date < scope.from)) return false;
    if (scope.to && (!review.date || review.date > scope.to)) return false;
    if (scope.stars) {
      if (scope.stars === 'text') { if (!hasText(review)) return false; }
      else if (scope.stars !== starBucket(review.stars)) return false;
    }
    if (scope.body === 'text' && !hasText(review)) return false;
    if (scope.body === 'rating' && hasText(review)) return false;
    if (scope.cities && scope.cities.length && !scope.cities.includes(String(review.city || '').trim() || '未提供')) return false;
    if (scope.tags && scope.tags.length) {
      const tags = review.reviewTags || [];
      if (scope.tagMode === 'all' ? !scope.tags.every((tag) => tags.includes(tag)) : !scope.tags.some((tag) => tags.includes(tag))) return false;
    }
    return true;
  }
  function scopeActive(scope = {}) {
    return Boolean(scope.from || scope.to || scope.stars || scope.body || (scope.tags && scope.tags.length) || (scope.cities && scope.cities.length));
  }
  function collectScoped(rows, scope = {}) {
    const unique = new Map();
    rows.forEach((row) => (row.reviewSamples || []).forEach((review) => {
      if (!reviewMatches(review, scope)) return;
      const key = review.id || JSON.stringify([review.date, review.stars, review.author, review.city, review.title, review.body]);
      if (!unique.has(key)) unique.set(key, { ...review, row });
    }));
    return [...unique.values()];
  }
  function scopedMetrics(row, scope = {}) {
    if (!scopeActive(scope)) {
      return { count: row.reviewCount, rating: row.rating, sales: row.estimatedSales, revenue: row.salesAmount, scoped: false, bodies: null };
    }
    const reviews = collectScoped([row], scope);
    const stars = reviews.map((review) => Number(review.stars)).filter((value) => value >= 1 && value <= 5);
    const count = reviews.length;
    return {
      count,
      rating: stars.length ? stars.reduce((sum, value) => sum + value, 0) / stars.length : null,
      sales: count * 20,
      revenue: row.price != null && Number.isFinite(Number(row.price)) ? count * 20 * Number(row.price) : null,
      scoped: true,
      bodies: reviews.filter(hasText).length
    };
  }
  function aggregateByKey(reviews, unit = 'month', keyOf = (review) => review.row.id, scope = {}) {
    const groups = new Map();
    const collect = (review) => {
      if (!reviewMatches(review, { from: scope.from, to: scope.to })) return null;
      if (!review.date) return null;
      const key = keyOf(review);
      if (key == null) return null;
      const period = periodKey(review.date, unit);
      if (!groups.has(key)) groups.set(key, new Map());
      const bucket = groups.get(key);
      const item = bucket.get(period) || { period, reviews: 0, sales: 0, revenue: 0 };
      item.reviews++; item.sales += 20;
      if (review.row.price != null && Number.isFinite(Number(review.row.price))) item.revenue += 20 * Number(review.row.price);
      bucket.set(period, item);
      return period;
    };
    const periods = new Set();
    reviews.forEach((review) => { const period = collect(review); if (period) periods.add(period); });
    if (!periods.size) return { periods: [], series: new Map() };
    const sorted = [...periods].sort();
    const cursor = new Date(sorted[0] + 'T00:00:00Z');
    const end = sorted[sorted.length - 1];
    const timeline = [];
    while (cursor.toISOString().slice(0, 10) <= end) {
      timeline.push(cursor.toISOString().slice(0, 10));
      if (unit === 'year') cursor.setUTCFullYear(cursor.getUTCFullYear() + 1);
      else if (unit === 'month') cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      else cursor.setUTCDate(cursor.getUTCDate() + (unit === 'week' ? 7 : 1));
    }
    const series = new Map();
    groups.forEach((bucket, key) => {
      series.set(key, timeline.map((period) => bucket.get(period) || { period, reviews: 0, sales: 0, revenue: 0 }));
    });
    return { periods: timeline, series };
  }
  function cityStats(reviews) {
    const groups = new Map();
    reviews.forEach((review) => {
      const city = String(review.city || '').trim() || '未提供';
      const item = groups.get(city) || { city, count: 0, bodies: 0, low: 0, stars: 0, rated: 0, sales: 0 };
      item.count++; item.sales += 20;
      if (hasText(review)) item.bodies++;
      const stars = Number(review.stars);
      if (stars >= 1 && stars <= 5) { item.stars += stars; item.rated++; }
      if (stars >= 1 && stars <= 2) item.low++;
      groups.set(city, item);
    });
    return [...groups.values()]
      .map((item) => ({ ...item, avg: item.rated ? item.stars / item.rated : null }))
      .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city, 'de'));
  }
  function starCounts(reviews) {
    const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, unknown: 0 };
    reviews.forEach((review) => {
      const stars = Number(review.stars);
      if (stars >= 1 && stars <= 5) counts[stars]++; else counts.unknown++;
    });
    return counts;
  }
  function tagStats(rows, reviews) {
    const selling = new Map();
    rows.forEach((row) => sellingTags(row).forEach((tag) => selling.set(tag, (selling.get(tag) || 0) + 1)));
    const reviewMap = new Map();
    reviews.forEach((review) => {
      const key = review.row;
      const topics = Array.isArray(review.reviewTopics) ? review.reviewTopics : [];
      const tagList = commentTags(review);
      const stars = Number(review.stars);
      const low = stars >= 1 && stars <= 2;
      const body = reviewText(review).toLowerCase();
      tagList.forEach((tag) => {
        const kind = tagKind(tag);
        const item = reviewMap.get(tag) || { tag, kind, topic: aspectTopic(tag), count: 0, low: 0, negative: 0, brands: new Set(), prices: [], defects: new Map() };
        item.count++;
        if (low) item.low++;
        if (kind === 'neg') {
          item.negative++;
          DEFECT_WORDS.forEach((word) => { if (body.includes(word.toLowerCase())) item.defects.set(word, (item.defects.get(word) || 0) + 1); });
        }
        if (key?.brand) item.brands.add(key.brand);
        const price = Number(key?.price);
        if (Number.isFinite(price)) item.prices.push(price);
        reviewMap.set(tag, item);
      });
    });
    const sellingRows = [...selling].map(([tag, count]) => ({ tag, count, type: 'selling', brands: brandCountBy('selling', tag, rows), median: medianPriceBy('selling', tag, rows), reviews: null }));
    const reviewRows = [...reviewMap.values()].map((item) => ({
      tag: item.tag,
      kind: item.kind,
      topic: item.topic,
      display: displayTag(item.tag),
      count: item.count,
      type: 'review',
      brands: item.brands.size,
      median: item.prices.length ? [...item.prices].sort((a, b) => a - b)[Math.floor((item.prices.length - 1) / 2)] : null,
      reviews: item.count,
      low: item.low,
      lowShare: item.count ? item.low / item.count : null,
      negative: item.negative,
      negativeShare: item.count ? item.negative / item.count : null,
      defects: [...item.defects].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([word, hits]) => `${word} ${hits}`)
    }));
    return {
      selling: sellingRows.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh')),
      review: reviewRows.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh'))
    };
  }
  function brandCountBy(kind, tag, rows) {
    return new Set(rows.filter((row) => sellingTags(row).includes(tag)).map((row) => row.brand).filter(Boolean)).size;
  }
  function medianPriceBy(kind, tag, rows) {
    const prices = rows.filter((row) => sellingTags(row).includes(tag)).map((row) => Number(row.price)).filter(Number.isFinite).sort((a, b) => a - b);
    return prices.length ? prices[Math.floor((prices.length - 1) / 2)] : null;
  }
  const api = { collectReviews, matchesProductTag, productMetrics, tooltipPosition, periodKey, aggregate, sellingTags, commentTags, countCommentTags, productReviewSource, sortProductRows,
    hasText, starBucket, reviewMatches, scopeActive, collectScoped, scopedMetrics, aggregateByKey, cityStats, starCounts, tagStats,
    reviewTopics, normalizeReviewTags, REVIEW_TOPICS, tagKind, displayTag, NEG_PREFIX, POS_PREFIX,
    reviewAspects, reviewTagList, aspectTopic, REVIEW_ASPECTS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZhioAnalytics = api;
})(typeof window === 'undefined' ? globalThis : window);
