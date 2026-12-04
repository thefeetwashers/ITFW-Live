// Free public case-status checker — Dec 3, 2026.
//
// WHAT THIS IS: the free tool that brings people to the site who are
// not clients yet, and makes them come back. A visitor types a
// 13-character USCIS receipt number and gets the case status in their
// language — no sign-in, no account, nothing stored.
//
// HONEST BOUNDARIES (do not weaken):
//   * SANDBOX = MOCK. The USCIS Case Status API is Sandbox-approved
//     only; Production is NOT granted (demo slots booked through
//     April 2027, earliest May 2027). Every result is labelled
//     "Sandbox — mock data from the USCIS test system. Not a live
//     lookup." Never present sandbox data as a live USCIS lookup.
//   * The USCIS status text itself is NEVER translated — it is shown
//     exactly as USCIS returns it (English). Only the PLAIN-ENGLISH
//     EXPLANATION of the status is translated (7 languages).
//   * The receipt number is used only for the one check. It is never
//     stored, logged, or saved to any account. The public route makes
//     NO database call at all. Displays show the masked receipt
//     (prefix + last 4) only.
//   * The public check is the visitor checking their OWN receipt —
//     the same as USCIS Case Status Online, which asks for a receipt
//     number and no login. The platform stores nothing and the
//     result is labelled sandbox/mock.
//   * No USCIS keys ever reach the browser: the checker component
//     calls only /api/public/case-status; the server calls USCIS
//     with its server-side credentials (lib/uscis.ts, back-end
//     mediator only).
//   * TRANSLATIONS: EN / ES / HT are written from the platform's own
//     verified wording; FR / PT are written here and ZH / AR are
//     best-effort — all four need a native-speaker review before
//     live send (platform rule). An unknown status is never guessed.
//
// ABUSE PROTECTION: per-IP rate limit (10 checks/minute) via the
// existing lib/rateLimit.ts, plus a public daily budget (500/day,
// in-process) so the public checker cannot burn the shared USCIS
// sandbox cap (1,000/day, enforced in lib/uscis.ts) and starve the
// signed-in professional/client path. Both fail closed with honest
// messages. Single-instance counters (same caveat as rateLimit.ts).
//
// ADAPTATIONS (EN source text is lib/caseTracking.ts
// PUBLIC_USCIS_STATUSES; two sentences were adapted for a public
// visitor with no portal): the RFE "See the RFE decoder below"
// (the decoder lives in the preparer dashboard, not this page) and
// the interview "Use the interview preparation in your portal" were
// dropped. Everything else is a faithful translation of the source.
import type { LanguageCode } from "./i18n";
import { apiUrl } from "@/lib/apiPath";

/** The public home page (static site) — the popup onboarding trigger
 *  ("Start your case — real account, real payment") lives there. */
export const PUBLIC_SITE_URL = "https://immigration.niptei.com";

/** USCIS Case Status Online — the visitor can check the same
 *  receipt there directly. Source: lib/caseTracking.ts
 *  USCIS_CASE_STATUS_URL. */
export const USCIS_CASE_STATUS_ONLINE_URL =
  "https://egov.uscis.gov/casestatus/landing.do";

/** Public API path the checker component calls (no auth). */
export const PUBLIC_CASE_STATUS_API_PATH = apiUrl("/api/public/case-status");

/** Per-IP rate limit for the public checker: 10 checks / minute. */
export const PUBLIC_CHECKER_RATE_LIMIT = { limit: 10, windowMs: 60_000 };

/** Public daily budget: 500 sandbox checks / day (in-process).
 *  The shared USCIS sandbox cap is 1,000/day (lib/uscis.ts) — the
 *  public checker keeps half in reserve for the signed-in path. */
export const PUBLIC_CHECKER_DAILY_BUDGET = 500;

// ---------------------------------------------------------------------------
// Public daily budget — pure helper (route holds the module state)
// ---------------------------------------------------------------------------

export interface PublicBudgetState {
  /** UTC date (YYYY-MM-DD) the counter belongs to. */
  windowDate: string;
  count: number;
}

export function initialPublicBudgetState(): PublicBudgetState {
  return { windowDate: "", count: 0 };
}

/** Pure budget check: allowed while today's public count is below
 *  the daily budget; a new day resets the counter. Never mutates
 *  its input — returns the next state alongside the decision. */
export function nextPublicBudgetCheck(
  state: PublicBudgetState,
  nowMs: number
): { allowed: boolean; nextState: PublicBudgetState } {
  const windowDate = new Date(nowMs).toISOString().slice(0, 10);
  const dayState =
    state.windowDate === windowDate
      ? state
      : { windowDate, count: 0 };
  if (dayState.count >= PUBLIC_CHECKER_DAILY_BUDGET) {
    return { allowed: false, nextState: dayState };
  }
  return {
    allowed: true,
    nextState: { windowDate, count: dayState.count + 1 },
  };
}

// ---------------------------------------------------------------------------
// UI strings — 7 languages. The USCIS status text itself is never
// translated; only the UI and the explanation are.
// ---------------------------------------------------------------------------

export interface PublicCheckerStrings {
  title: string;
  subtitle: string;
  languageLabel: string;
  receiptLabel: string;
  receiptPlaceholder: string;
  receiptHelp: string;
  checkButton: string;
  checking: string;
  invalidLength: string;
  invalidFormat: string;
  sandboxLabel: string;
  honestNote: string;
  privacyNote: string;
  resultHeading: string;
  statusLabel: string;
  explanationLabel: string;
  nextStepLabel: string;
  formTypeLabel: string;
  submittedLabel: string;
  modifiedLabel: string;
  checkedAtLabel: string;
  watchTitle: string;
  watchBody: string;
  watchCta: string;
  intakeCta: string;
  uscisLinkLabel: string;
  rateLimited: string;
  notConnected: string;
  dailyLimitReached: string;
  tryAgain: string;
  backToFreeTools: string;
}

export const PUBLIC_CHECKER_STRINGS: Record<LanguageCode, PublicCheckerStrings> = {
  en: {
    title: "Check your case status — free",
    subtitle:
      "Type the 13-character receipt number from your USCIS receipt notice. We check the USCIS test system and show you the status in your language. No account needed — and nothing you type here is stored.",
    languageLabel: "Language",
    receiptLabel: "USCIS receipt number",
    receiptPlaceholder: "IOE0928374651",
    receiptHelp:
      "13 characters — 3 letters (IOE, EAC, WAC, LIN, SRC, NBC, MSC) + 10 digits. Find it on your USCIS receipt notice (Form I-797C).",
    checkButton: "Check my case status",
    checking: "Checking…",
    invalidLength:
      "A USCIS receipt number is 13 characters — 3 letters + 10 digits.",
    invalidFormat:
      "The format is a 3-letter service-center prefix (IOE, EAC, WAC, LIN, SRC, NBC, MSC) followed by 10 digits.",
    sandboxLabel:
      "Sandbox — mock data from the USCIS test system. Not a live lookup.",
    honestNote:
      "We show your case status from USCIS public status and from your own file with us. We cannot see inside the officer's file.",
    privacyNote:
      "Your receipt number is used only for this one check. It is not stored, logged, or saved to any account.",
    resultHeading: "Your case status",
    statusLabel: "Status, as USCIS shows it",
    explanationLabel: "What this means",
    nextStepLabel: "What to do next",
    formTypeLabel: "Form",
    submittedLabel: "Filed",
    modifiedLabel: "Last changed",
    checkedAtLabel: "Checked",
    watchTitle: "Want us to watch this case for you?",
    watchBody:
      "Start your case with Immigration with NIPTEI and we will track it, remind you of deadlines, and tell you when anything changes.",
    watchCta: "Start your case — real account, real payment",
    intakeCta: "Continue to guided intake",
    uscisLinkLabel: "Check the same receipt on USCIS Case Status Online",
    rateLimited:
      "Too many checks — please wait {seconds} second(s) and try again.",
    notConnected: "USCIS checking is not connected yet — nothing was checked.",
    dailyLimitReached:
      "The free checker has reached today's limit. Try again tomorrow.",
    tryAgain: "Try again",
    backToFreeTools: "← All free tools",
  },
  es: {
    title: "Revise el estado de su caso — gratis",
    subtitle:
      "Escriba el número de recibo de 13 caracteres de su aviso de recibo de USCIS. Consultamos el sistema de prueba de USCIS y le mostramos el estado en su idioma. No necesita cuenta — y nada de lo que escriba aquí se guarda.",
    languageLabel: "Idioma",
    receiptLabel: "Número de recibo de USCIS",
    receiptPlaceholder: "IOE0928374651",
    receiptHelp:
      "13 caracteres — 3 letras (IOE, EAC, WAC, LIN, SRC, NBC, MSC) + 10 dígitos. Lo encuentra en su aviso de recibo de USCIS (Formulario I-797C).",
    checkButton: "Revisar el estado de mi caso",
    checking: "Revisando…",
    invalidLength:
      "El número de recibo de USCIS tiene 13 caracteres — 3 letras + 10 dígitos.",
    invalidFormat:
      "El formato es un prefijo de 3 letras del centro de servicio (IOE, EAC, WAC, LIN, SRC, NBC, MSC) seguido de 10 dígitos.",
    sandboxLabel:
      "Sandbox — datos de muestra del sistema de prueba de USCIS. No es una consulta en vivo.",
    honestNote:
      "Mostramos el estado de su caso según el estado público de USCIS y según su propio expediente con nosotros. No podemos ver dentro del expediente del oficial.",
    privacyNote:
      "Su número de recibo se usa solo para esta consulta. No se guarda, no se registra ni se almacena en ninguna cuenta.",
    resultHeading: "El estado de su caso",
    statusLabel: "Estado, como lo muestra USCIS",
    explanationLabel: "Qué significa esto",
    nextStepLabel: "Qué hacer ahora",
    formTypeLabel: "Formulario",
    submittedLabel: "Presentado",
    modifiedLabel: "Último cambio",
    checkedAtLabel: "Consultado",
    watchTitle: "¿Quiere que vigilemos este caso por usted?",
    watchBody:
      "Inicie su caso con Immigration with NIPTEI y lo seguiremos, le recordaremos las fechas límite y le avisaremos cuando algo cambie.",
    watchCta: "Inicie su caso — cuenta real, pago real",
    intakeCta: "Continuar a la admisión guiada",
    uscisLinkLabel: "Revise el mismo recibo en USCIS Case Status Online",
    rateLimited:
      "Demasiadas consultas — espere {seconds} segundo(s) e inténtelo de nuevo.",
    notConnected: "La consulta a USCIS aún no está conectada — no se revisó nada.",
    dailyLimitReached:
      "El verificador gratuito llegó a su límite de hoy. Inténtelo mañana.",
    tryAgain: "Intentar de nuevo",
    backToFreeTools: "← Todas las herramientas gratuitas",
  },
  ht: {
    title: "Tcheke estati ka ou a — gratis",
    subtitle:
      "Tape nimewo resi 13 karaktè ki sou avi resi USCIS ou a. Nou tcheke sistèm tès USCIS la epi nou montre ou estati a nan lang ou. Ou pa bezwen kont — epi anyen ou tape isit la pa anrejistre.",
    languageLabel: "Lang",
    receiptLabel: "Nimewo resi USCIS",
    receiptPlaceholder: "IOE0928374651",
    receiptHelp:
      "13 karaktè — 3 lèt (IOE, EAC, WAC, LIN, SRC, NBC, MSC) + 10 chif. Ou jwenn li sou avi resi USCIS ou a (Fòm I-797C).",
    checkButton: "Tcheke estati ka mwen an",
    checking: "N ap tcheke…",
    invalidLength:
      "Nimewo resi USCIS la gen 13 karaktè — 3 lèt + 10 chif.",
    invalidFormat:
      "Fòma a se yon prefiks 3 lèt sant sèvis la (IOE, EAC, WAC, LIN, SRC, NBC, MSC) ki suiv pa 10 chif.",
    sandboxLabel:
      "Sandbox — done tès ki soti nan sistèm tès USCIS la. Se pa yon chèk an dirèk.",
    honestNote:
      "Nou montre estati ka ou a dapre estati piblik USCIS la ak dapre pwòp dosye ou avèk nou. Nou pa ka wè andedan dosye ofisye a.",
    privacyNote:
      "Nimewo resi ou a sèvi sèlman pou chèk sa a. Li pa anrejistre, li pa ekri nan jounal, epi li pa sove nan okenn kont.",
    resultHeading: "Estati ka ou a",
    statusLabel: "Estati a, jan USCIS montre li",
    explanationLabel: "Sa sa vle di",
    nextStepLabel: "Sa pou fè apre",
    formTypeLabel: "Fòm",
    submittedLabel: "Depoze",
    modifiedLabel: "Dènye chanjman",
    checkedAtLabel: "Tcheke",
    watchTitle: "Ou vle nou veye ka sa a pou ou?",
    watchBody:
      "Kòmanse ka ou ak Immigration with NIPTEI epi n ap swiv li, raple ou dat limit yo, epi di ou lè yon bagay chanje.",
    watchCta: "Kòmanse ka ou — kont reyèl, peman reyèl",
    intakeCta: "Kontinye nan admisyon gide a",
    uscisLinkLabel: "Tcheke menm resi a sou USCIS Case Status Online",
    rateLimited:
      "Twòp chèk — tanpri tann {seconds} segond epi eseye ankò.",
    notConnected: "Chèk USCIS la poko konekte — yo pa tcheke anyen.",
    dailyLimitReached:
      "Chèk gratis la rive nan limit jodi a. Eseye demen.",
    tryAgain: "Eseye ankò",
    backToFreeTools: "← Tout zouti gratis yo",
  },
  fr: {
    title: "Vérifiez le statut de votre dossier — gratuit",
    subtitle:
      "Saisissez le numéro de récépissé de 13 caractères figurant sur votre avis de réception de l'USCIS. Nous consultons le système de test de l'USCIS et vous montrons le statut dans votre langue. Aucun compte n'est nécessaire — et rien de ce que vous saisissez ici n'est enregistré.",
    languageLabel: "Langue",
    receiptLabel: "Numéro de récépissé USCIS",
    receiptPlaceholder: "IOE0928374651",
    receiptHelp:
      "13 caractères — 3 lettres (IOE, EAC, WAC, LIN, SRC, NBC, MSC) + 10 chiffres. Vous le trouvez sur votre avis de réception de l'USCIS (formulaire I-797C).",
    checkButton: "Vérifier le statut de mon dossier",
    checking: "Vérification…",
    invalidLength:
      "Un numéro de récépissé USCIS compte 13 caractères — 3 lettres + 10 chiffres.",
    invalidFormat:
      "Le format est un préfixe de 3 lettres du centre de service (IOE, EAC, WAC, LIN, SRC, NBC, MSC) suivi de 10 chiffres.",
    sandboxLabel:
      "Sandbox — données fictives du système de test de l'USCIS. Ce n'est pas une recherche en direct.",
    honestNote:
      "Nous montrons le statut de votre dossier d'après le statut public de l'USCIS et d'après votre propre dossier chez nous. Nous ne pouvons pas voir à l'intérieur du dossier de l'agent.",
    privacyNote:
      "Votre numéro de récépissé n'est utilisé que pour cette vérification. Il n'est ni enregistré, ni consigné, ni sauvegardé dans aucun compte.",
    resultHeading: "Le statut de votre dossier",
    statusLabel: "Statut, tel que l'USCIS l'affiche",
    explanationLabel: "Ce que cela signifie",
    nextStepLabel: "Que faire ensuite",
    formTypeLabel: "Formulaire",
    submittedLabel: "Déposé",
    modifiedLabel: "Dernière modification",
    checkedAtLabel: "Vérifié le",
    watchTitle: "Voulez-vous que nous surveillions ce dossier pour vous ?",
    watchBody:
      "Commencez votre dossier avec Immigration with NIPTEI et nous le suivrons, nous vous rappellerons les échéances et nous vous dirons quand quelque chose change.",
    watchCta: "Commencez votre dossier — vrai compte, vrai paiement",
    intakeCta: "Continuer vers l'admission guidée",
    uscisLinkLabel: "Vérifiez le même récépissé sur USCIS Case Status Online",
    rateLimited:
      "Trop de vérifications — veuillez attendre {seconds} seconde(s) et réessayer.",
    notConnected: "La vérification USCIS n'est pas encore connectée — rien n'a été vérifié.",
    dailyLimitReached:
      "Le vérificateur gratuit a atteint sa limite du jour. Réessayez demain.",
    tryAgain: "Réessayer",
    backToFreeTools: "← Tous les outils gratuits",
  },
  pt: {
    title: "Verifique o status do seu caso — grátis",
    subtitle:
      "Digite o número de recibo de 13 caracteres do seu aviso de recebimento do USCIS. Consultamos o sistema de teste do USCIS e mostramos o status no seu idioma. Não é preciso conta — e nada do que você digitar aqui é armazenado.",
    languageLabel: "Idioma",
    receiptLabel: "Número de recibo do USCIS",
    receiptPlaceholder: "IOE0928374651",
    receiptHelp:
      "13 caracteres — 3 letras (IOE, EAC, WAC, LIN, SRC, NBC, MSC) + 10 dígitos. Você o encontra no seu aviso de recebimento do USCIS (Formulário I-797C).",
    checkButton: "Verificar o status do meu caso",
    checking: "Verificando…",
    invalidLength:
      "Um número de recibo do USCIS tem 13 caracteres — 3 letras + 10 dígitos.",
    invalidFormat:
      "O formato é um prefixo de 3 letras do centro de serviço (IOE, EAC, WAC, LIN, SRC, NBC, MSC) seguido de 10 dígitos.",
    sandboxLabel:
      "Sandbox — dados de teste do sistema de testes do USCIS. Não é uma consulta ao vivo.",
    honestNote:
      "Mostramos o status do seu caso com base no status público do USCIS e no seu próprio arquivo conosco. Não podemos ver dentro do arquivo do oficial.",
    privacyNote:
      "Seu número de recibo é usado apenas para esta verificação. Ele não é armazenado, registrado ou salvo em nenhuma conta.",
    resultHeading: "O status do seu caso",
    statusLabel: "Status, como o USCIS o mostra",
    explanationLabel: "O que isso significa",
    nextStepLabel: "O que fazer em seguida",
    formTypeLabel: "Formulário",
    submittedLabel: "Protocolado",
    modifiedLabel: "Última alteração",
    checkedAtLabel: "Verificado em",
    watchTitle: "Quer que acompanhemos este caso para você?",
    watchBody:
      "Comece seu caso com a Immigration with NIPTEI e nós o acompanharemos, lembraremos você dos prazos e avisaremos quando algo mudar.",
    watchCta: "Comece seu caso — conta real, pagamento real",
    intakeCta: "Continuar para a admissão guiada",
    uscisLinkLabel: "Verifique o mesmo recibo no USCIS Case Status Online",
    rateLimited:
      "Verificações demais — aguarde {seconds} segundo(s) e tente novamente.",
    notConnected: "A verificação do USCIS ainda não está conectada — nada foi verificado.",
    dailyLimitReached:
      "O verificador gratuito atingiu o limite de hoje. Tente novamente amanhã.",
    tryAgain: "Tentar novamente",
    backToFreeTools: "← Todas as ferramentas gratuitas",
  },
  zh: {
    title: "免费查询您的案件状态",
    subtitle:
      "请输入 USCIS 收据通知上的 13 位收据号码。我们会查询 USCIS 测试系统，并用您的语言显示状态。无需账户——您在此输入的任何内容都不会被保存。",
    languageLabel: "语言",
    receiptLabel: "USCIS 收据号码",
    receiptPlaceholder: "IOE0928374651",
    receiptHelp:
      "13 个字符——3 个字母（IOE、EAC、WAC、LIN、SRC、NBC、MSC）+ 10 位数字。您可以在 USCIS 收据通知（I-797C 表格）上找到它。",
    checkButton: "查询我的案件状态",
    checking: "查询中…",
    invalidLength: "USCIS 收据号码为 13 个字符——3 个字母 + 10 位数字。",
    invalidFormat:
      "格式为 3 个字母的服务中心前缀（IOE、EAC、WAC、LIN、SRC、NBC、MSC），后跟 10 位数字。",
    sandboxLabel: "Sandbox（沙盒）——来自 USCIS 测试系统的模拟数据。不是实时查询。",
    honestNote:
      "我们根据 USCIS 的公开状态以及您在我们这里的档案显示您的案件状态。我们无法看到官员档案内部。",
    privacyNote: "您的收据号码仅用于本次查询。不会被存储、记录或保存到任何账户。",
    resultHeading: "您的案件状态",
    statusLabel: "状态（USCIS 显示的原文）",
    explanationLabel: "这是什么意思",
    nextStepLabel: "下一步该做什么",
    formTypeLabel: "表格",
    submittedLabel: "提交日期",
    modifiedLabel: "最后更新",
    checkedAtLabel: "查询时间",
    watchTitle: "希望我们帮您关注这个案件吗？",
    watchBody:
      "通过 Immigration with NIPTEI 开始您的案件，我们将跟踪它、提醒您截止日期，并在有任何变化时通知您。",
    watchCta: "开始您的案件——真实账户，真实付款",
    intakeCta: "继续进入引导式受理",
    uscisLinkLabel: "在 USCIS 在线案件状态页面查询同一收据",
    rateLimited: "查询次数过多——请等待 {seconds} 秒后重试。",
    notConnected: "USCIS 查询尚未连接——未进行任何查询。",
    dailyLimitReached: "免费查询已达到今日上限。请明天再试。",
    tryAgain: "重试",
    backToFreeTools: "← 所有免费工具",
  },
  ar: {
    title: "تحقق من حالة قضيتك — مجانًا",
    subtitle:
      "اكتب رقم الإيصال المكوّن من 13 حرفًا من إشعار إيصال USCIS الخاص بك. نتحقق من نظام اختبار USCIS ونعرض لك الحالة بلغتك. لا حاجة إلى حساب — ولا يتم حفظ أي شيء تكتبه هنا.",
    languageLabel: "اللغة",
    receiptLabel: "رقم إيصال USCIS",
    receiptPlaceholder: "IOE0928374651",
    receiptHelp:
      "13 حرفًا — 3 أحرف (IOE، EAC، WAC، LIN، SRC، NBC، MSC) + 10 أرقام. تجده على إشعار إيصال USCIS الخاص بك (النموذج I-797C).",
    checkButton: "تحقق من حالة قضيتي",
    checking: "جارٍ التحقق…",
    invalidLength: "يتكون رقم إيصال USCIS من 13 حرفًا — 3 أحرف + 10 أرقام.",
    invalidFormat:
      "الصيغة هي بادئة من 3 أحرف لمركز الخدمة (IOE، EAC، WAC، LIN، SRC، NBC، MSC) تليها 10 أرقام.",
    sandboxLabel: "Sandbox — بيانات تجريبية من نظام اختبار USCIS. ليست بحثًا مباشرًا.",
    honestNote:
      "نعرض حالة قضيتك بناءً على الحالة العامة لدى USCIS وعلى ملفك الخاص لدينا. لا يمكننا رؤية ما داخل ملف الموظف.",
    privacyNote: "يُستخدم رقم إيصالك لهذا التحقق فقط. لا يتم تخزينه أو تسجيله أو حفظه في أي حساب.",
    resultHeading: "حالة قضيتك",
    statusLabel: "الحالة، كما تعرضها USCIS",
    explanationLabel: "ماذا يعني هذا",
    nextStepLabel: "ماذا تفعل بعد ذلك",
    formTypeLabel: "النموذج",
    submittedLabel: "تاريخ التقديم",
    modifiedLabel: "آخر تحديث",
    checkedAtLabel: "تم التحقق في",
    watchTitle: "هل تريد أن نتابع هذه القضية نيابة عنك؟",
    watchBody:
      "ابدأ قضيتك مع Immigration with NIPTEI وسنتابعها ونذكّرك بالمواعيد النهائية ونخبرك عند حدوث أي تغيير.",
    watchCta: "ابدأ قضيتك — حساب حقيقي ودفع حقيقي",
    intakeCta: "تابع إلى القبول الموجَّه",
    uscisLinkLabel: "تحقق من نفس الإيصال على USCIS Case Status Online",
    rateLimited: "عمليات تحقق كثيرة جدًا — يرجى الانتظار {seconds} ثانية والمحاولة مرة أخرى.",
    notConnected: "التحقق من USCIS غير متصل بعد — لم يتم التحقق من أي شيء.",
    dailyLimitReached: "وصل المدقق المجاني إلى حد اليوم. حاول مرة أخرى غدًا.",
    tryAgain: "حاول مرة أخرى",
    backToFreeTools: "← جميع الأدوات المجانية",
  },
};

/** UI strings for a language code; unknown codes fall back to
 *  English — never an empty page, never a guessed translation. */
export function checkerStrings(lang: string): PublicCheckerStrings {
  const found = (PUBLIC_CHECKER_STRINGS as Record<string, PublicCheckerStrings>)[lang];
  return found ?? PUBLIC_CHECKER_STRINGS.en;
}

// ---------------------------------------------------------------------------
// Translated explanations — the plain-English meaning + next step for
// each of the 12 USCIS public status words (source EN text:
// lib/caseTracking.ts PUBLIC_USCIS_STATUSES). Keyed by the EXACT
// English status text. The status text itself is never translated.
// ---------------------------------------------------------------------------

export interface TranslatedExplanation {
  plainEnglish: string;
  nextStep: string;
}

export const PUBLIC_STATUS_EXPLANATIONS: Record<
  string,
  Record<LanguageCode, TranslatedExplanation>
> = {
  "Case Was Received": {
    en: {
      plainEnglish:
        "USCIS has your filing and has given it a receipt number. This only means it arrived — nothing has been decided.",
      nextStep:
        "Keep the receipt notice (Form I-797C). Watch for the biometrics appointment letter.",
    },
    es: {
      plainEnglish:
        "USCIS recibió su solicitud y le dio un número de recibo. Esto solo significa que llegó — no se ha decidido nada.",
      nextStep:
        "Guarde el aviso de recibo (Formulario I-797C). Esté atento a la carta de cita para datos biométricos.",
    },
    ht: {
      plainEnglish:
        "USCIS resevwa dosye ou a epi li ba ou yon nimewo resi. Sa vle di sèlman li rive — yo poko deside anyen.",
      nextStep:
        "Kenbe avi resi a (Fòm I-797C). Veye lèt randevou pou anprent yo.",
    },
    fr: {
      plainEnglish:
        "L'USCIS a reçu votre dossier et lui a attribué un numéro de récépissé. Cela signifie seulement qu'il est arrivé — rien n'a été décidé.",
      nextStep:
        "Conservez l'avis de réception (formulaire I-797C). Surveillez la lettre de rendez-vous pour la biométrie.",
    },
    pt: {
      plainEnglish:
        "O USCIS recebeu seu pedido e deu a ele um número de recibo. Isso só significa que ele chegou — nada foi decidido.",
      nextStep:
        "Guarde o aviso de recebimento (Formulário I-797C). Fique atento à carta de agendamento da biometria.",
    },
    zh: {
      plainEnglish: "USCIS 已收到您的申请并给了收据号码。这只表示申请已送达——尚未作出任何决定。",
      nextStep: "请保留收据通知（I-797C 表格）。留意生物识别预约信。",
    },
    ar: {
      plainEnglish: "استلمت USCIS طلبك وأعطته رقم إيصال. هذا يعني فقط أنه وصل — ولم يُتخذ أي قرار بعد.",
      nextStep: "احتفظ بإشعار الإيصال (النموذج I-797C). ترقّب خطاب موعد القياسات الحيوية.",
    },
  },
  "Case Was Received and A Receipt Notice Was Sent": {
    en: {
      plainEnglish:
        "USCIS received your filing and mailed the receipt notice. This only means it arrived — nothing has been decided.",
      nextStep:
        "Keep the receipt notice (Form I-797C). Watch for the biometrics appointment letter.",
    },
    es: {
      plainEnglish:
        "USCIS recibió su solicitud y envió por correo el aviso de recibo. Esto solo significa que llegó — no se ha decidido nada.",
      nextStep:
        "Guarde el aviso de recibo (Formulario I-797C). Esté atento a la carta de cita para datos biométricos.",
    },
    ht: {
      plainEnglish:
        "USCIS resevwa dosye ou a epi li voye avi resi a pa lapòs. Sa vle di sèlman li rive — yo poko deside anyen.",
      nextStep:
        "Kenbe avi resi a (Fòm I-797C). Veye lèt randevou pou anprent yo.",
    },
    fr: {
      plainEnglish:
        "L'USCIS a reçu votre dossier et a envoyé l'avis de réception par courrier. Cela signifie seulement qu'il est arrivé — rien n'a été décidé.",
      nextStep:
        "Conservez l'avis de réception (formulaire I-797C). Surveillez la lettre de rendez-vous pour la biométrie.",
    },
    pt: {
      plainEnglish:
        "O USCIS recebeu seu pedido e enviou o aviso de recebimento pelo correio. Isso só significa que ele chegou — nada foi decidido.",
      nextStep:
        "Guarde o aviso de recebimento (Formulário I-797C). Fique atento à carta de agendamento da biometria.",
    },
    zh: {
      plainEnglish: "USCIS 已收到您的申请并已邮寄收据通知。这只表示申请已送达——尚未作出任何决定。",
      nextStep: "请保留收据通知（I-797C 表格）。留意生物识别预约信。",
    },
    ar: {
      plainEnglish: "استلمت USCIS طلبك وأرسلت إشعار الإيصال بالبريد. هذا يعني فقط أنه وصل — ولم يُتخذ أي قرار بعد.",
      nextStep: "احتفظ بإشعار الإيصال (النموذج I-797C). ترقّب خطاب موعد القياسات الحيوية.",
    },
  },
  "Biometrics Appointment Was Scheduled": {
    en: {
      plainEnglish:
        "USCIS has set a date to take your fingerprints, photo, and signature. This is a routine step, not a decision.",
      nextStep:
        "Go to the appointment on the date in the letter, with the letter and a photo ID. Tell your preparer at once if you cannot go.",
    },
    es: {
      plainEnglish:
        "USCIS fijó una fecha para tomar sus huellas dactilares, foto y firma. Este es un paso de rutina, no una decisión.",
      nextStep:
        "Vaya a la cita en la fecha indicada en la carta, con la carta y una identificación con foto. Avise a su preparador de inmediato si no puede ir.",
    },
    ht: {
      plainEnglish:
        "USCIS fikse yon dat pou pran anprent ou, foto ou, ak siyati ou. Se yon etap woutin, pa yon desizyon.",
      nextStep:
        "Ale nan randevou a nan dat ki nan lèt la, ak lèt la ak yon pyès idantite ak foto. Di preparatè ou touswit si ou pa ka ale.",
    },
    fr: {
      plainEnglish:
        "L'USCIS a fixé une date pour prendre vos empreintes digitales, votre photo et votre signature. C'est une étape de routine, pas une décision.",
      nextStep:
        "Présentez-vous au rendez-vous à la date indiquée dans la lettre, avec la lettre et une pièce d'identité avec photo. Prévenez votre préparateur immédiatement si vous ne pouvez pas y aller.",
    },
    pt: {
      plainEnglish:
        "O USCIS marcou uma data para coletar suas impressões digitais, foto e assinatura. Esta é uma etapa de rotina, não uma decisão.",
      nextStep:
        "Compareça ao agendamento na data indicada na carta, com a carta e um documento com foto. Avise seu preparador imediatamente se não puder ir.",
    },
    zh: {
      plainEnglish: "USCIS 已安排日期采集您的指纹、照片和签名。这是常规步骤，不是决定。",
      nextStep: "请按信中日期前往预约，携带信件和带照片的身份证件。如果无法前往，请立即告知您的文件准备员。",
    },
    ar: {
      plainEnglish: "حددت USCIS موعدًا لأخذ بصماتك وصورتك وتوقيعك. هذه خطوة روتينية وليست قرارًا.",
      nextStep: "اذهب إلى الموعد في التاريخ المذكور في الخطاب، ومعك الخطاب وبطاقة هوية تحمل صورة. أخبر معدّ مستنداتك فورًا إذا لم تتمكن من الذهاب.",
    },
  },
  "Case Is Being Actively Reviewed By USCIS": {
    en: {
      plainEnglish:
        "An officer has your file open and is reviewing it. This does not mean a decision is near, and it does not say what the officer is looking at.",
      nextStep:
        "Nothing to send unless USCIS asks. Keep your address updated with USCIS and keep your documents ready.",
    },
    es: {
      plainEnglish:
        "Un oficial tiene su expediente abierto y lo está revisando. Esto no significa que una decisión esté cerca, ni dice qué está revisando el oficial.",
      nextStep:
        "No envíe nada a menos que USCIS lo pida. Mantenga su dirección actualizada con USCIS y tenga sus documentos listos.",
    },
    ht: {
      plainEnglish:
        "Yon ofisye gen dosye ou a louvri epi l ap egzamine li. Sa pa vle di yon desizyon pre, epi li pa di sa ofisye a ap gade.",
      nextStep:
        "Pa voye anyen sof si USCIS mande li. Kenbe adrès ou ajou ak USCIS epi kenbe dokiman ou yo pare.",
    },
    fr: {
      plainEnglish:
        "Un agent a votre dossier ouvert et l'examine. Cela ne signifie pas qu'une décision est proche, et cela ne dit pas ce que l'agent examine.",
      nextStep:
        "N'envoyez rien sauf si l'USCIS le demande. Gardez votre adresse à jour auprès de l'USCIS et gardez vos documents prêts.",
    },
    pt: {
      plainEnglish:
        "Um oficial está com seu processo aberto e o analisando. Isso não significa que uma decisão esteja próxima, nem diz o que o oficial está analisando.",
      nextStep:
        "Não envie nada, a menos que o USCIS peça. Mantenha seu endereço atualizado no USCIS e mantenha seus documentos prontos.",
    },
    zh: {
      plainEnglish: "一名官员已打开您的档案并正在审核。这并不意味着决定临近，也不说明官员在看什么。",
      nextStep: "除非 USCIS 要求，否则无需寄送任何材料。请及时更新您在 USCIS 的地址，并准备好您的文件。",
    },
    ar: {
      plainEnglish: "لدى أحد الموظفين ملفك مفتوحًا وهو يراجعه. هذا لا يعني أن القرار قريب، ولا يوضح ما الذي يراجعه الموظف.",
      nextStep: "لا ترسل شيئًا ما لم تطلبه USCIS. حافظ على تحديث عنوانك لدى USCIS واحتفظ بمستنداتك جاهزة.",
    },
  },
  "Request for Additional Evidence Was Sent": {
    en: {
      plainEnglish:
        "USCIS needs more evidence before it can decide. This is not a denial — but the reply has a deadline printed on the notice, and missing it can end the case.",
      nextStep:
        "Read the notice with your preparer, gather exactly what it asks for, and reply before the deadline on the notice.",
    },
    es: {
      plainEnglish:
        "USCIS necesita más evidencia antes de poder decidir. Esto no es una negación — pero la respuesta tiene una fecha límite impresa en el aviso, y no cumplirla puede terminar el caso.",
      nextStep:
        "Lea el aviso con su preparador, reúna exactamente lo que pide y responda antes de la fecha límite del aviso.",
    },
    ht: {
      plainEnglish:
        "USCIS bezwen plis prèv anvan li ka deside. Sa pa yon refi — men repons lan gen yon dat limit ki ekri sou avi a, epi si ou rate li, sa ka fini ka a.",
      nextStep:
        "Li avi a ak preparatè ou, rasanble egzakteman sa li mande a, epi reponn anvan dat limit ki sou avi a.",
    },
    fr: {
      plainEnglish:
        "L'USCIS a besoin de plus de preuves avant de pouvoir décider. Ce n'est pas un refus — mais la réponse a une date limite imprimée sur l'avis, et la manquer peut mettre fin au dossier.",
      nextStep:
        "Lisez l'avis avec votre préparateur, rassemblez exactement ce qu'il demande et répondez avant la date limite indiquée sur l'avis.",
    },
    pt: {
      plainEnglish:
        "O USCIS precisa de mais evidências antes de poder decidir. Isso não é uma negação — mas a resposta tem um prazo impresso no aviso, e perdê-lo pode encerrar o caso.",
      nextStep:
        "Leia o aviso com seu preparador, reúna exatamente o que ele pede e responda antes do prazo indicado no aviso.",
    },
    zh: {
      plainEnglish: "USCIS 在作出决定之前需要更多证据。这不是拒绝——但回复有通知上印明的截止日期，错过它可能导致案件终结。",
      nextStep: "请与您的文件准备员一起阅读通知，收集通知要求的确切材料，并在通知上的截止日期前回复。",
    },
    ar: {
      plainEnglish: "تحتاج USCIS إلى مزيد من الأدلة قبل أن تتمكن من اتخاذ القرار. هذا ليس رفضًا — لكن الرد له موعد نهائي مطبوع على الإشعار، وتفويته قد ينهي القضية.",
      nextStep: "اقرأ الإشعار مع معدّ مستنداتك، واجمع بالضبط ما يطلبه، وردّ قبل الموعد النهائي المذكور في الإشعار.",
    },
  },
  "Response To USCIS' Request For Evidence Was Received": {
    en: {
      plainEnglish:
        "USCIS received your reply to the Request for Evidence. The case goes back into review — this does not mean it is approved.",
      nextStep:
        "Nothing to send unless USCIS asks again. Keep a copy of everything you sent.",
    },
    es: {
      plainEnglish:
        "USCIS recibió su respuesta a la Solicitud de Evidencia Adicional. El caso vuelve a revisión — esto no significa que esté aprobado.",
      nextStep:
        "No envíe nada a menos que USCIS lo pida de nuevo. Guarde una copia de todo lo que envió.",
    },
    ht: {
      plainEnglish:
        "USCIS resevwa repons ou a Demann Prèv Anplis la. Ka a retounen nan egzamen — sa pa vle di li apwouve.",
      nextStep:
        "Pa voye anyen sof si USCIS mande ankò. Kenbe yon kopi tout sa ou te voye.",
    },
    fr: {
      plainEnglish:
        "L'USCIS a reçu votre réponse à la demande de preuves supplémentaires. Le dossier retourne en examen — cela ne signifie pas qu'il est approuvé.",
      nextStep:
        "N'envoyez rien sauf si l'USCIS le demande à nouveau. Gardez une copie de tout ce que vous avez envoyé.",
    },
    pt: {
      plainEnglish:
        "O USCIS recebeu sua resposta à Solicitação de Evidências Adicionais. O caso volta para análise — isso não significa que foi aprovado.",
      nextStep:
        "Não envie nada, a menos que o USCIS peça novamente. Guarde uma cópia de tudo o que você enviou.",
    },
    zh: {
      plainEnglish: "USCIS 已收到您对补件要求的回复。案件将重新进入审核——这并不意味着已获批准。",
      nextStep: "除非 USCIS 再次要求，否则无需寄送任何材料。请保留您寄送的所有材料的副本。",
    },
    ar: {
      plainEnglish: "استلمت USCIS ردك على طلب الأدلة الإضافية. تعود القضية إلى المراجعة — وهذا لا يعني أنه تمت الموافقة عليها.",
      nextStep: "لا ترسل شيئًا ما لم تطلبه USCIS مرة أخرى. احتفظ بنسخة من كل ما أرسلته.",
    },
  },
  "Interview Was Scheduled": {
    en: {
      plainEnglish:
        "USCIS has set a date to interview you. The interview is part of the review — it is not an approval.",
      nextStep:
        "Go to the interview on the date in the letter, with the originals of your documents.",
    },
    es: {
      plainEnglish:
        "USCIS fijó una fecha para entrevistarlo. La entrevista es parte de la revisión — no es una aprobación.",
      nextStep:
        "Vaya a la entrevista en la fecha indicada en la carta, con los originales de sus documentos.",
    },
    ht: {
      plainEnglish:
        "USCIS fikse yon dat pou fè entèvyou avè ou. Entèvyou a fè pati egzamen an — li pa yon apwobasyon.",
      nextStep:
        "Ale nan entèvyou a nan dat ki nan lèt la, ak orijinal dokiman ou yo.",
    },
    fr: {
      plainEnglish:
        "L'USCIS a fixé une date pour vous interviewer. L'entretien fait partie de l'examen — ce n'est pas une approbation.",
      nextStep:
        "Présentez-vous à l'entretien à la date indiquée dans la lettre, avec les originaux de vos documents.",
    },
    pt: {
      plainEnglish:
        "O USCIS marcou uma data para entrevistá-lo. A entrevista faz parte da análise — não é uma aprovação.",
      nextStep:
        "Compareça à entrevista na data indicada na carta, com os originais de seus documentos.",
    },
    zh: {
      plainEnglish: "USCIS 已安排面谈日期。面谈是审核的一部分——不是批准。",
      nextStep: "请按信中日期前往面谈，并携带文件的原件。",
    },
    ar: {
      plainEnglish: "حددت USCIS موعدًا لمقابلتك. المقابلة جزء من المراجعة — وليست موافقة.",
      nextStep: "اذهب إلى المقابلة في التاريخ المذكور في الخطاب، ومعك أصول مستنداتك.",
    },
  },
  "New Card Is Being Produced": {
    en: {
      plainEnglish:
        "USCIS approved the benefit tied to the card and is making the card. The card itself has not been mailed yet.",
      nextStep:
        "Make sure the mailing address USCIS has is correct. Watch for the card in the mail.",
    },
    es: {
      plainEnglish:
        "USCIS aprobó el beneficio vinculado a la tarjeta y está produciendo la tarjeta. La tarjeta aún no ha sido enviada por correo.",
      nextStep:
        "Asegúrese de que la dirección postal que tiene USCIS sea correcta. Esté atento a la tarjeta en el correo.",
    },
    ht: {
      plainEnglish:
        "USCIS apwouve benefis ki lye ak kat la epi l ap fè kat la. Yo poko voye kat la pa lapòs.",
      nextStep:
        "Asire w adrès postal USCIS genyen an kòrèk. Veye kat la nan lapòs la.",
    },
    fr: {
      plainEnglish:
        "L'USCIS a approuvé l'avantage lié à la carte et fabrique la carte. La carte elle-même n'a pas encore été envoyée par courrier.",
      nextStep:
        "Vérifiez que l'adresse postale dont dispose l'USCIS est correcte. Surveillez l'arrivée de la carte par courrier.",
    },
    pt: {
      plainEnglish:
        "O USCIS aprovou o benefício vinculado ao cartão e está produzindo o cartão. O cartão em si ainda não foi enviado pelo correio.",
      nextStep:
        "Certifique-se de que o endereço postal que o USCIS tem está correto. Fique atento ao cartão no correio.",
    },
    zh: {
      plainEnglish: "USCIS 已批准与该卡相关的福利，正在制卡。卡片本身尚未寄出。",
      nextStep: "请确认 USCIS 所存的邮寄地址正确无误。留意邮件中的卡片。",
    },
    ar: {
      plainEnglish: "وافقت USCIS على المنفعة المرتبطة بالبطاقة وهي تصنع البطاقة. لم يتم إرسال البطاقة نفسها بالبريد بعد.",
      nextStep: "تأكد من أن عنوان البريد لدى USCIS صحيح. ترقّب وصول البطاقة بالبريد.",
    },
  },
  "Card Was Delivered To Me By The Post Office": {
    en: {
      plainEnglish:
        "The post office delivered the card. Check the name, date of birth, and dates on the card as soon as it arrives.",
      nextStep:
        "Check the card for errors and tell your preparer at once if anything is wrong. Keep the card safe.",
    },
    es: {
      plainEnglish:
        "La oficina de correos entregó la tarjeta. Revise el nombre, la fecha de nacimiento y las fechas de la tarjeta tan pronto como llegue.",
      nextStep:
        "Revise la tarjeta por errores y avise a su preparador de inmediato si algo está mal. Guarde la tarjeta en un lugar seguro.",
    },
    ht: {
      plainEnglish:
        "Lapòs la te livre kat la. Tcheke non an, dat nesans lan, ak dat yo sou kat la touswit lè li rive.",
      nextStep:
        "Tcheke kat la pou erè epi di preparatè ou touswit si gen yon bagay ki pa bon. Kenbe kat la an sekirite.",
    },
    fr: {
      plainEnglish:
        "La poste a livré la carte. Vérifiez le nom, la date de naissance et les dates sur la carte dès son arrivée.",
      nextStep:
        "Vérifiez la carte pour détecter les erreurs et prévenez votre préparateur immédiatement si quelque chose ne va pas. Gardez la carte en sécurité.",
    },
    pt: {
      plainEnglish:
        "Os correios entregaram o cartão. Verifique o nome, a data de nascimento e as datas no cartão assim que ele chegar.",
      nextStep:
        "Verifique o cartão quanto a erros e avise seu preparador imediatamente se algo estiver errado. Guarde o cartão em segurança.",
    },
    zh: {
      plainEnglish: "邮局已送达卡片。请在收到后立即核对卡片上的姓名、出生日期和日期。",
      nextStep: "请检查卡片是否有错误，如有任何问题请立即告知您的文件准备员。请妥善保管卡片。",
    },
    ar: {
      plainEnglish: "سلّم مكتب البريد البطاقة. تحقق من الاسم وتاريخ الميلاد والتواريخ على البطاقة فور وصولها.",
      nextStep: "تحقق من البطاقة بحثًا عن الأخطاء وأخبر معدّ مستنداتك فورًا إذا كان هناك أي خطأ. احتفظ بالبطاقة في مكان آمن.",
    },
  },
  "Case Was Approved": {
    en: {
      plainEnglish:
        "USCIS approved this filing. Read the approval notice — it says what was approved and what happens next (for example, a card in the mail, or the case moving to NVC).",
      nextStep:
        "Read the approval notice with your preparer and follow the next step it names. If the case goes to NVC, log the NVC case number here.",
    },
    es: {
      plainEnglish:
        "USCIS aprobó esta solicitud. Lea el aviso de aprobación — dice qué fue aprobado y qué sigue (por ejemplo, una tarjeta por correo, o el caso pasando a NVC).",
      nextStep:
        "Lea el aviso de aprobación con su preparador y siga el siguiente paso que indica. Si el caso pasa a NVC, registre el número de caso de NVC aquí.",
    },
    ht: {
      plainEnglish:
        "USCIS apwouve demann sa a. Li avi apwobasyon an — li di sa ki te apwouve ak sa k ap vini apre (pa egzanp, yon kat nan lapòs la, oswa ka a k ap ale nan NVC).",
      nextStep:
        "Li avi apwobasyon an ak preparatè ou epi swiv pwochen etap li endike a. Si ka a ale nan NVC, anrejistre nimewo ka NVC a isit la.",
    },
    fr: {
      plainEnglish:
        "L'USCIS a approuvé ce dossier. Lisez l'avis d'approbation — il indique ce qui a été approuvé et ce qui se passe ensuite (par exemple, une carte par courrier, ou le transfert du dossier au NVC).",
      nextStep:
        "Lisez l'avis d'approbation avec votre préparateur et suivez la prochaine étape qu'il indique. Si le dossier va au NVC, enregistrez le numéro de dossier NVC ici.",
    },
    pt: {
      plainEnglish:
        "O USCIS aprovou este pedido. Leia o aviso de aprovação — ele diz o que foi aprovado e o que acontece em seguida (por exemplo, um cartão pelo correio, ou o caso indo para o NVC).",
      nextStep:
        "Leia o aviso de aprovação com seu preparador e siga o próximo passo que ele indica. Se o caso for para o NVC, registre o número do caso do NVC aqui.",
    },
    zh: {
      plainEnglish: "USCIS 已批准此申请。请阅读批准通知——其中说明了批准的内容和下一步（例如，邮寄绿卡，或案件转至 NVC）。",
      nextStep: "请与您的文件准备员一起阅读批准通知，并按照其中说明的下一步操作。如果案件转至 NVC，请在此记录 NVC 案件号码。",
    },
    ar: {
      plainEnglish: "وافقت USCIS على هذا الطلب. اقرأ إشعار الموافقة — فهو يوضح ما تمت الموافقة عليه وما يحدث بعد ذلك (على سبيل المثال، بطاقة بالبريد، أو انتقال القضية إلى NVC).",
      nextStep: "اقرأ إشعار الموافقة مع معدّ مستنداتك واتبع الخطوة التالية التي يذكرها. إذا انتقلت القضية إلى NVC، فسجّل رقم قضية NVC هنا.",
    },
  },
  "Case Was Denied": {
    en: {
      plainEnglish:
        "USCIS did not approve this filing. The denial notice says why and whether you can appeal, reopen, or refile — those are legal questions.",
      nextStep:
        "Do not guess what to do next. Show the denial notice to a licensed attorney or DOJ-accredited representative right away — deadlines apply.",
    },
    es: {
      plainEnglish:
        "USCIS no aprobó esta solicitud. El aviso de negación dice por qué y si puede apelar, reabrir o volver a presentar — esas son preguntas legales.",
      nextStep:
        "No adivine qué hacer. Muestre el aviso de negación a un abogado con licencia o a un representante acreditado por el DOJ de inmediato — hay fechas límite.",
    },
    ht: {
      plainEnglish:
        "USCIS pa apwouve demann sa a. Avi refi a di poukisa epi si ou ka fè apèl, relouvri, oswa depoze ankò — se kesyon legal.",
      nextStep:
        "Pa devine sa pou fè apre. Montre avi refi a bay yon avoka ki gen lisans oswa yon reprezantan akredite DOJ touswit — gen dat limit.",
    },
    fr: {
      plainEnglish:
        "L'USCIS n'a pas approuvé ce dossier. L'avis de refus indique pourquoi et si vous pouvez faire appel, rouvrir ou déposer à nouveau — ce sont des questions juridiques.",
      nextStep:
        "Ne devinez pas quoi faire ensuite. Montrez l'avis de refus à un avocat agréé ou à un représentant accrédité du DOJ immédiatement — des délais s'appliquent.",
    },
    pt: {
      plainEnglish:
        "O USCIS não aprovou este pedido. O aviso de negação diz por quê e se você pode recorrer, reabrir ou apresentar novamente — essas são questões jurídicas.",
      nextStep:
        "Não adivinhe o que fazer em seguida. Mostre o aviso de negação a um advogado licenciado ou a um representante credenciado do DOJ imediatamente — há prazos.",
    },
    zh: {
      plainEnglish: "USCIS 未批准此申请。拒绝通知会说明原因以及您是否可以上诉、重开或重新提交——这些都是法律问题。",
      nextStep: "不要猜测下一步该做什么。请立即将拒绝通知出示给有执照的律师或 DOJ 认可代表——有截止日期适用。",
    },
    ar: {
      plainEnglish: "لم توافق USCIS على هذا الطلب. يوضح إشعار الرفض السبب وما إذا كان بإمكانك الاستئناف أو إعادة الفتح أو إعادة التقديم — وهذه أسئلة قانونية.",
      nextStep: "لا تخمّن ما يجب فعله بعد ذلك. اعرض إشعار الرفض على محامٍ مرخّص أو ممثل معتمد من وزارة العدل فورًا — فالمواعيد النهائية تسري.",
    },
  },
  "Case Was Transferred To Another Office": {
    en: {
      plainEnglish:
        "USCIS moved your file to a different office. This is a routine routing step and does not mean anything about the outcome.",
      nextStep:
        "Nothing to send. The receipt number stays the same — keep checking the same case status page.",
    },
    es: {
      plainEnglish:
        "USCIS trasladó su expediente a otra oficina. Este es un paso de rutina y no significa nada sobre el resultado.",
      nextStep:
        "No hay nada que enviar. El número de recibo sigue siendo el mismo — siga revisando la misma página de estado del caso.",
    },
    ht: {
      plainEnglish:
        "USCIS deplase dosye ou a nan yon lòt biwo. Se yon etap woutin epi li pa vle di anyen sou rezilta a.",
      nextStep:
        "Pa gen anyen pou voye. Nimewo resi a rete menm lan — kontinye tcheke menm paj estati ka a.",
    },
    fr: {
      plainEnglish:
        "L'USCIS a transféré votre dossier vers un autre bureau. C'est une étape d'acheminement de routine et cela ne signifie rien quant au résultat.",
      nextStep:
        "Rien à envoyer. Le numéro de récépissé reste le même — continuez à consulter la même page de suivi du dossier.",
    },
    pt: {
      plainEnglish:
        "O USCIS transferiu seu processo para outro escritório. Esta é uma etapa rotineira de encaminhamento e não significa nada sobre o resultado.",
      nextStep:
        "Nada a enviar. O número do recibo permanece o mesmo — continue verificando a mesma página de status do caso.",
    },
    zh: {
      plainEnglish: "USCIS 已将您的档案转至另一个办公室。这是常规的转送步骤，与结果无关。",
      nextStep: "无需寄送任何材料。收据号码保持不变——请继续在同一案件状态页面查询。",
    },
    ar: {
      plainEnglish: "نقلت USCIS ملفك إلى مكتب آخر. هذه خطوة توجيه روتينية ولا تعني شيئًا عن النتيجة.",
      nextStep: "لا شيء لإرساله. يبقى رقم الإيصال كما هو — واصل التحقق من صفحة حالة القضية نفسها.",
    },
  },
};

/** Explanation for a status text USCIS returned that is NOT in our
 *  list of public status words — never guessed, in 7 languages. */
export const UNKNOWN_STATUS_EXPLANATION: Record<LanguageCode, TranslatedExplanation> = {
  en: {
    plainEnglish:
      "This status text is not in our list of USCIS public status words, so we cannot explain it here. Check the exact words on the USCIS Case Status Online page — do not guess what it means.",
    nextStep:
      "Open the USCIS Case Status Online page from the link below, read the status there, and ask your preparer to log it here.",
  },
  es: {
    plainEnglish:
      "Este texto de estado no está en nuestra lista de palabras de estado público de USCIS, así que no podemos explicarlo aquí. Revise las palabras exactas en la página de USCIS Case Status Online — no adivine lo que significa.",
    nextStep:
      "Abra la página de USCIS Case Status Online desde el enlace de abajo, lea el estado allí y pida a su preparador que lo registre aquí.",
  },
  ht: {
    plainEnglish:
      "Tèks estati sa a pa nan lis mo estati piblik USCIS nou an, kidonk nou pa ka eksplike li isit la. Tcheke mo egzak yo sou paj USCIS Case Status Online lan — pa devine sa li vle di.",
    nextStep:
      "Louvri paj USCIS Case Status Online lan apati lyen ki anba a, li estati a la, epi mande preparatè ou pou li anrejistre li isit la.",
  },
  fr: {
    plainEnglish:
      "Ce texte de statut ne figure pas dans notre liste des statuts publics de l'USCIS, nous ne pouvons donc pas l'expliquer ici. Vérifiez les mots exacts sur la page USCIS Case Status Online — ne devinez pas ce que cela signifie.",
    nextStep:
      "Ouvrez la page USCIS Case Status Online à partir du lien ci-dessous, lisez le statut et demandez à votre préparateur de l'enregistrer ici.",
  },
  pt: {
    plainEnglish:
      "Este texto de status não está em nossa lista de palavras de status público do USCIS, por isso não podemos explicá-lo aqui. Verifique as palavras exatas na página USCIS Case Status Online — não adivinhe o que significa.",
    nextStep:
      "Abra a página USCIS Case Status Online pelo link abaixo, leia o status lá e peça ao seu preparador para registrá-lo aqui.",
  },
  zh: {
    plainEnglish: "此状态文字不在我们的 USCIS 公开状态用语列表中，因此无法在此解释。请查看 USCIS 在线案件状态页面上的确切文字——不要猜测其含义。",
    nextStep: "请通过下方链接打开 USCIS 在线案件状态页面，在那里阅读状态，并请您的文件准备员在此记录。",
  },
  ar: {
    plainEnglish: "نص الحالة هذا ليس في قائمتنا لكلمات حالة USCIS العامة، لذا لا يمكننا شرحه هنا. تحقق من الكلمات الدقيقة على صفحة USCIS Case Status Online — ولا تخمّن معناها.",
    nextStep: "افتح صفحة USCIS Case Status Online من الرابط أدناه، واقرأ الحالة هناك، واطلب من معدّ مستنداتك تسجيلها هنا.",
  },
};

/** Translate the explanation for a USCIS status text. Matching is
 *  case-insensitive and trims whitespace (same rule as
 *  explainPublicStatus in lib/caseTracking.ts). Returns known:false
 *  with the translated "unknown" text when the status is not in our
 *  list — never a guessed explanation. `translated` is false only
 *  when the requested language has no translation and the English
 *  text was returned instead. */
export function translatePublicExplanation(
  statusText: string,
  lang: LanguageCode
): {
  known: boolean;
  plainEnglish: string;
  nextStep: string;
  translated: boolean;
} {
  const normalized = (statusText ?? "").trim().toLowerCase();
  const keys = Object.keys(PUBLIC_STATUS_EXPLANATIONS);
  let foundKey: string | null = null;
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].toLowerCase() === normalized) {
      foundKey = keys[i];
      break;
    }
  }
  if (foundKey) {
    const perLang = PUBLIC_STATUS_EXPLANATIONS[foundKey];
    const entry = perLang[lang] ?? perLang.en;
    return {
      known: true,
      plainEnglish: entry.plainEnglish,
      nextStep: entry.nextStep,
      translated: perLang[lang] !== undefined,
    };
  }
  const unknown = UNKNOWN_STATUS_EXPLANATION[lang] ?? UNKNOWN_STATUS_EXPLANATION.en;
  return {
    known: false,
    plainEnglish: unknown.plainEnglish,
    nextStep: unknown.nextStep,
    translated: UNKNOWN_STATUS_EXPLANATION[lang] !== undefined,
  };
}
