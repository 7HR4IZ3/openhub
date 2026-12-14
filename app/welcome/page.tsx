import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { GitHubLogoIcon } from "@radix-ui/react-icons";
import { CalendarSpell, CodeLines, Face, Kicker, Shot } from "@/components/landing/parts";
import { PointerField } from "@/components/landing/pointer-field";
import { Reveal } from "@/components/landing/reveal";
import { ScrollStage } from "@/components/landing/scroll-stage";
import { QUAKE } from "@/components/landing/quake";
import { TEMPO_PARSE } from "@/components/landing/tempo";
import { UrlSwap } from "@/components/landing/url-swap";
import {
  BugIcon,
  BulbIcon,
  HeartIcon,
  MaintainerIcon,
  PinIcon,
  ReplyIcon,
  SparkleIcon,
  TourIcon,
  ZapIcon,
} from "@/components/ui/action-icons";
import { TOUR_SEED } from "@/convex/tourSeedData";
import { tourAreaLabel } from "@/lib/tours";
import { LogoMark, Wordmark } from "@/components/ui/wordmark";
import { jsonLd, SITE_DESCRIPTION, SITE_TITLE, siteJsonLd, siteOrigin } from "@/lib/site";
import "./welcome.css";

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
  // Signed-out visitors see this page at `/`; that's the address to share and index.
  // No openGraph object of its own: one would replace the root's, share image and all.
  alternates: { canonical: "/" },
};

/** Lines 14–18 of tempo's parse.ts: the length check everyone talks about. */
const SELECTED = [14, 15, 16, 17, 18];
const isSelected = (n: number) => (SELECTED.includes(n) ? "is-sel" : undefined);
/** Lines 560–562 of q_math.c: bits to integer, the magic number, back to float. */
const isMagic = (n: number) => (n >= 560 && n <= 562 ? "is-sel" : undefined);

/**
 * The landing page. Signed-out visitors see it at `/` (proxy.ts rewrites
 * the request) until they choose to look around. Everything on it is
 * fictional (tempo, Ana Lima, Kenji Sato, Maya Rivera, Theo Okafor) except the
 * hero's code, quoted unchanged from Quake III Arena's GPL-2.0 source, and
 * Tours, which names the real repositories the starting tours walk through.
 */
export default function WelcomePage() {
  return (
    <div className="wl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(siteJsonLd(siteOrigin())) }} />
      <TopBar />
      <main>
        <Hero />
        <Transmutation />
        <Cabinet />
        <Tours />
        <Swap />
        <Mentions />
        <Wall />
        <Owners />
        <Rules />
      </main>
      <Finale />
    </div>
  );
}

function TopBar() {
  return (
    <header className="wl-top">
      <Link href="/welcome" aria-label="OpenHub" className="wl-top-brand">
        <Wordmark />
      </Link>
      <nav className="wl-top-nav" aria-label="Get started">
        <Link href="/explore/tours" className="wl-top-link">
          Tours
        </Link>
        <Link href="/explore" className="wl-top-link">
          Explore
        </Link>
        <Link href="/signin" className="wl-btn wl-btn-ink wl-btn-sm">
          Sign in
        </Link>
      </nav>
    </header>
  );
}

function Calls({ center = false }: { center?: boolean }) {
  return (
    <div className={center ? "wl-calls wl-calls-center" : "wl-calls"}>
      <Link href="/signin" className="wl-btn wl-btn-ink">
        <GitHubLogoIcon aria-hidden width={17} height={17} />
        Continue with GitHub
      </Link>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full load, so the proxy can set the browse cookie */}
      <a href="/?browse" className="wl-btn wl-btn-ghost">
        Look around first
        <span aria-hidden className="wl-arrow">
          →
        </span>
      </a>
    </div>
  );
}

/* ------------------------------------------------------------------ hero */

function Hero() {
  return (
    <PointerField as="section" className="wl-hero">
      <div className="wl-wall" aria-hidden>
        <pre className="wl-code wl-code-dim">
          <CodeLines code={QUAKE.code} start={QUAKE.first} lineClass={isMagic} />
        </pre>
        <pre className="wl-code wl-code-lit">
          <CodeLines code={QUAKE.code} start={QUAKE.first} lineClass={isMagic} />
        </pre>
        <div className="wl-lens" />
        <Margin
          line={549}
          x={30}
          hue={2}
          name="Kenji Sato"
          tilt={-2}
          delay={0}
          text="Why not just 1 / sqrt(x)? Was it really that slow?"
        />
        <Margin
          line={558}
          x={99}
          hue={6}
          name="Maya Rivera"
          tilt={1.5}
          delay={1}
          text="Read the float's bits as a long, subtract from a magic number, read them back."
        />
        <Margin
          line={565}
          x={99}
          hue={1}
          name="Theo Okafor"
          tilt={-1}
          delay={2}
          til
          text="One Newton step and it's within 0.2%."
        />
      </div>
      <p className="wl-wall-credit">
        Quake III Arena, {QUAKE.path} · id Software, {QUAKE.license}
      </p>
      <div className="wl-hero-copy">
        <p className="wl-kicker wl-rise" style={{ "--d": 0 } as CSSProperties}>
          <LogoMark size={18} />A social network for reading code
        </p>
        <h1 className="wl-h1 wl-rise" style={{ "--d": 1 } as CSSProperties}>
          Every line of open source is a <span className="wl-highlight">conversation</span>.
        </h1>
        <p className="wl-lede wl-rise" style={{ "--d": 2 } as CSSProperties}>
          Read any public repository, select the lines that matter, and talk about them with the people who wrote them.
        </p>
        <div className="wl-rise" style={{ "--d": 3 } as CSSProperties}>
          <Calls />
        </div>
      </div>
    </PointerField>
  );
}

function Margin({
  line,
  x,
  hue,
  name,
  text,
  til = false,
  tilt,
  delay,
}: {
  line: number;
  x: number;
  hue: number;
  name: string;
  text: string;
  til?: boolean;
  tilt: number;
  delay: number;
}) {
  return (
    <figure
      className="wl-note"
      style={{ "--line": line - QUAKE.first, "--x": x, "--tilt": `${tilt}deg`, "--delay": delay } as CSSProperties}
    >
      <svg className="wl-note-thread" viewBox="0 0 60 40" preserveAspectRatio="none">
        <path d="M0 20 C 20 20, 30 4, 60 6" />
      </svg>
      <figcaption className="wl-note-who">
        <Face letter={name.charAt(0)} hue={hue} />
        <span>{name}</span>
        {til && <BulbIcon active className="size-[14px] text-til" />}
      </figcaption>
      <blockquote>{text}</blockquote>
    </figure>
  );
}

/* --------------------------------------------------------- transmutation */

const STEPS = [
  { n: "1", title: "Select", text: "Tap a line number, then shift-click another. The range lights up." },
  {
    n: "2",
    title: "Pin",
    text: "OpenHub pins the lines to the commit and fetches them from GitHub itself, so a quote can't be changed.",
  },
  { n: "3", title: "Post", text: "Say what you noticed. The excerpt travels with your words, exactly as it was." },
  {
    n: "4",
    title: "Discuss",
    text: "Replies, reactions and the people who maintain the code, all on the lines that started it.",
  },
];

function Transmutation() {
  return (
    <ScrollStage className="wl-spell" steps={4} id="how" label="How a post is made">
      <div className="wl-spell-pin">
        <div className="wl-spell-copy">
          <Kicker>How it works</Kicker>
          <h2 className="wl-h2">From a line of code to a conversation.</h2>
          <ol className="wl-steps">
            {STEPS.map((s, i) => (
              <li key={s.n} data-i={i}>
                <span className="wl-step-n">{s.n}</span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="wl-spell-scene" aria-hidden>
          <article className="wl-morph">
            <div className="wl-morph-head">
              <div className="wl-morph-who">
                <Face letter="A" hue={5} />
                <b>Ana Lima</b>
                <MaintainerIcon className="size-[15px] text-accent" />
                <span>@ana · 2h</span>
              </div>
              <p className="wl-morph-text">
                Why tempo refuses anything over 64 characters before the regex runs. A hostile string can&apos;t make it
                backtrack for seconds.
              </p>
            </div>
            <div className="wl-morph-file">
              <div className="wl-morph-bar">
                <span>
                  ana/tempo <i>/</i> src/parse.ts
                </span>
              </div>
              <pre className="wl-code">
                <CodeLines code={TEMPO_PARSE} first={9} last={24} lineClass={isSelected} />
              </pre>
              <span className="wl-pin">
                <PinIcon className="size-[14px]" />
                7d3c9a4 · L14–18
              </span>
            </div>
            <div className="wl-morph-foot">
              <span className="wl-react is-on" style={{ "--to": 24 } as CSSProperties}>
                <BulbIcon active className="size-[17px] text-til" />
                <b />
              </span>
              <span className="wl-react" style={{ "--to": 11 } as CSSProperties}>
                <HeartIcon className="size-[17px]" />
                <b />
              </span>
              <span className="wl-react" style={{ "--to": 6 } as CSSProperties}>
                <SparkleIcon className="size-[17px]" />
                <b />
              </span>
              <span className="wl-react" style={{ "--to": 3 } as CSSProperties}>
                <ReplyIcon className="size-[17px]" />
                <b />
              </span>
            </div>
          </article>
          <div className="wl-replies">
            <Reply hue={2} name="Kenji Sato" handle="kenji" k={0}>
              Why 64 and not 100?
            </Reply>
            <Reply hue={5} name="Ana Lima" handle="ana" owner k={1}>
              Past 64 the pattern starts to crawl. 64 covers every real duration we&apos;ve seen.
            </Reply>
            <Reply hue={6} name="Maya Rivera" handle="maya-r" k={2}>
              cc <span className="text-accent">@theo</span>, this is the trick for our parser.
            </Reply>
          </div>
        </div>
      </div>
    </ScrollStage>
  );
}

function Reply({
  hue,
  name,
  handle,
  owner = false,
  k,
  children,
}: {
  hue: number;
  name: string;
  handle: string;
  owner?: boolean;
  k: number;
  children: React.ReactNode;
}) {
  return (
    <div className="wl-reply" style={{ "--k": k } as CSSProperties}>
      <Face letter={name.charAt(0)} hue={hue} />
      <div>
        <p className="wl-reply-who">
          <b>{name}</b>
          {owner && <MaintainerIcon className="size-[13px] text-accent" />}
          <span>@{handle}</span>
        </p>
        <p className="wl-reply-text">{children}</p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- reader */

const READER = [
  ["Symbol outline", "Jump to any function or type in the file."],
  ["History and blame", "Who changed a line, when, and in which commit."],
  ["Branches and compare", "Read any branch or tag, or two of them side by side."],
  ["⌘K", "Every file in the repository, a few keystrokes away."],
];

function Cabinet() {
  return (
    <PointerField as="section" className="wl-cabinet">
      <div className="wl-cab-copy">
        <Kicker n="01">The reader</Kicker>
        <h2 className="wl-h2">A reader that gets out of the way.</h2>
        <p className="wl-body">
          Folders, rendered READMEs and highlighted source, at a link that never moves. On a phone too: tap a line, tap
          another, and the range is yours.
        </p>
        <dl className="wl-feats">
          {READER.map(([t, d]) => (
            <div key={t}>
              <dt>{t}</dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="wl-cab-stage">
        <div className="wl-tilt">
          <Shot
            name="reader"
            width={2000}
            height={1250}
            className="wl-frame"
            alt="The OpenHub reader showing tempo's parse.ts with lines 14 to 22 selected and the action bar open."
          />
          <span className="wl-foil" aria-hidden />
        </div>
        <div className="wl-phone">
          <Shot
            name="phone"
            width={780}
            height={1688}
            alt="The reader on a phone, with lines 14 to 18 selected and the action bar at the bottom."
          />
        </div>
      </div>
    </PointerField>
  );
}

/* ----------------------------------------------------------------- tours */

/** The first tours of the library, one per area, each the first of its area on `/explore/tours`. */
const FEATURED_TOURS = TOUR_SEED.slice(0, 6);

function Tours() {
  return (
    <section className="wl-tours">
      <Kicker n="02">Tours</Kicker>
      <h2 className="wl-h2 wl-center">Not sure where to start? Take a tour.</h2>
      <p className="wl-body wl-center">
        {TOUR_SEED.length} guided walks through code you&rsquo;ve heard of. Each step opens the real file at the lines
        that matter, with a note beside them. No account needed.
      </p>
      <ul className="wl-tours-grid">
        {FEATURED_TOURS.map((t) => (
          <li key={t.title}>
            <Link href={`/explore/tours?area=${t.area}`} className="wl-tour">
              <span className="wl-tour-meta">
                <TourIcon className="size-4" />
                {tourAreaLabel(t.area)} · {t.steps.length} steps
              </span>
              <span className="wl-tour-title">{t.title}</span>
              <span className="wl-tour-repo">
                {t.owner}/{t.repo}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/explore/tours" className="wl-btn wl-btn-ink wl-tours-cta">
        Browse all tours
        <span aria-hidden className="wl-arrow">
          →
        </span>
      </Link>
    </section>
  );
}

/* ------------------------------------------------------------------ swap */

function Swap() {
  return (
    <section className="wl-swap-section">
      <Kicker n="03">The link swap</Kicker>
      <h2 className="wl-h2 wl-center">Change one word in any GitHub link.</h2>
      <p className="wl-body wl-center">
        Swap <code>github.com</code> for OpenHub and the same file opens in the reader, at the same lines, with the
        conversation beside it.
      </p>
      <UrlSwap />
    </section>
  );
}

/* -------------------------------------------------------------- mentions */

/** Who the picker offers first, inside out. */
const RINGS = [
  {
    r: 1,
    label: "In this thread",
    people: [
      ["A", 5],
      ["K", 2],
    ],
  },
  {
    r: 2,
    label: "People you follow",
    people: [
      ["M", 6],
      ["J", 4],
      ["S", 1],
    ],
  },
  {
    r: 3,
    label: "Everyone else",
    people: [
      ["T", 1],
      ["L", 3],
      ["R", 4],
      ["N", 2],
    ],
  },
] as const;

function Mentions() {
  return (
    <section className="wl-mentions">
      <div className="wl-mentions-copy">
        <Kicker n="04">Mentions</Kicker>
        <h2 className="wl-h2">
          Type <span className="wl-at">@</span> and the right people come first.
        </h2>
        <p className="wl-body">
          In a reply, the people already in the thread lead: the author, whoever they mentioned, everyone who answered.
          Then the people you follow. Maintainers wear their badge.
        </p>
        <PickerDemo />
      </div>
      <div className="wl-orbit-wrap">
        <div className="wl-orbits" aria-hidden>
          {RINGS.map((ring) => (
            <div key={ring.r} className="wl-ring" data-ring={ring.r}>
              {ring.people.map(([letter, hue], i) => (
                <span
                  key={i}
                  className="wl-orbit"
                  style={{ "--a": `${(360 / ring.people.length) * i + ring.r * 23}deg` } as CSSProperties}
                >
                  <Face letter={letter} hue={hue} />
                </span>
              ))}
            </div>
          ))}
          <span className="wl-at-core">@</span>
        </div>
        <p className="wl-orbit-key">
          {RINGS.map((ring) => (
            <span key={ring.r}>
              <i aria-hidden />
              {ring.label}
            </span>
          ))}
        </p>
      </div>
    </section>
  );
}

/** The mention picker, live: the reply is typed, then the suggestions arrive in their groups. */
function PickerDemo() {
  return (
    <Reveal
      className="wl-pick"
      label="A reply reading 'Good catch. cc @', suggesting Ana Lima and Kenji Sato from the thread first, then Maya Rivera, whom you follow, then Theo Okafor."
    >
      <div className="wl-pk-composer">
        <Face letter="Y" hue={2} />
        <div>
          <p className="wl-pk-reply">
            Replying to <span className="text-accent">@ana</span>
          </p>
          <p className="wl-pk-text">
            Good catch. cc <span className="wl-pk-at">@</span>
            <i className="wl-caret" />
          </p>
        </div>
      </div>
      <div className="wl-pk-pop">
        <p className="wl-pk-group">In this conversation</p>
        <PickRow k={0} letter="A" hue={5} name="Ana Lima" handle="ana" badge="owner" active />
        <PickRow k={1} letter="K" hue={2} name="Kenji Sato" handle="kenji" />
        <p className="wl-pk-group">Following</p>
        <PickRow k={2} letter="M" hue={6} name="Maya Rivera" handle="maya-r" />
        <p className="wl-pk-group">People</p>
        <PickRow k={3} letter="T" hue={1} name="Theo Okafor" handle="theo" badge="contributor" />
      </div>
    </Reveal>
  );
}

function PickRow({
  k,
  letter,
  hue,
  name,
  handle,
  badge,
  active = false,
}: {
  k: number;
  letter: string;
  hue: number;
  name: string;
  handle: string;
  badge?: "owner" | "contributor";
  active?: boolean;
}) {
  return (
    <div className="wl-pk-row" data-active={active ? "" : undefined} style={{ "--k": k } as CSSProperties}>
      <Face letter={letter} hue={hue} />
      <b>{name}</b>
      {badge && <MaintainerIcon className={badge === "owner" ? "size-[15px] text-accent" : "size-[15px] text-ink-3"} />}
      <span>@{handle}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ wall */

const WALL: [string, number, number, string][][] = [
  [
    ["post-p1", 1000, 642, "A post by Ana Lima quoting lines 14 to 18 of tempo's parse.ts."],
    ["owner", 1800, 1209, "Ana Lima's owner page with pinned repositories."],
    ["post-p2", 1000, 532, "A question from Kenji Sato about tempo."],
  ],
  [
    ["activity", 1200, 1017, "Ana's recent activity: pushes, a release and merged pull requests."],
    ["post-p3", 1000, 627, "A post by Maya Rivera quoting tempo's units.ts."],
    ["mention", 1000, 633, "The mention picker in a reply."],
  ],
  [
    ["reader", 2000, 1250, "The reader with lines selected."],
    ["calendar", 1932, 336, "A contributions calendar."],
    ["post-p1", 1000, 642, "A post quoting tempo."],
  ],
  [
    ["post-p2", 1000, 532, "A question about tempo."],
    ["owner", 1800, 1209, "An owner page."],
    ["post-p3", 1000, 627, "A post quoting units.ts."],
  ],
];

function Wall() {
  return (
    <section className="wl-wallsec">
      <div className="wl-wall-copy">
        <Kicker n="05">The feed</Kicker>
        <h2 className="wl-h2">A feed made of code, not hot takes.</h2>
        <p className="wl-body">
          Posts quote real lines at real commits. Questions get answered, maintainers get a badge, and the best excerpts
          are a reaction away:{" "}
          <span className="wl-reacts">
            <HeartIcon className="size-4 text-like" />
            <BulbIcon className="size-4 text-til" />
            <BugIcon className="size-4 text-bug" />
            <SparkleIcon className="size-4 text-clean" />
            <ZapIcon className="size-4 text-wow" />
          </span>
        </p>
      </div>
      <div className="wl-iso" aria-hidden>
        <div className="wl-iso-plane">
          {WALL.map((col, i) => (
            <div key={i} className="wl-iso-col" style={{ "--speed": `${[64, 82, 72, 90][i]}s` } as CSSProperties}>
              {[0, 1, 2].map((copy) =>
                col.map(([name, w, h, alt], j) => (
                  <Shot
                    key={`${copy}-${j}`}
                    name={name}
                    width={w}
                    height={h}
                    alt={copy ? "" : alt}
                    className="wl-iso-shot"
                  />
                )),
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- owners */

function Owners() {
  return (
    <section className="wl-owners">
      <div className="wl-owners-copy">
        <Kicker n="06">Owner pages</Kicker>
        <h2 className="wl-h2 wl-center">Every GitHub owner already has a page.</h2>
        <p className="wl-body wl-center">
          Pinned repositories, the profile README, contributions and activity, and everything people on OpenHub have
          said about their code. Swap the host on any profile link to open it.
        </p>
      </div>
      <div className="wl-cal-frame">
        <div className="wl-cal-months" aria-hidden>
          {["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map((m) => (
            <span key={m}>{m}</span>
          ))}
        </div>
        <PointerField className="wl-cal-lamp">
          <CalendarSpell word="OPENHUB" cols={53} className="wl-cal-wide" />
          <CalendarSpell word="READ" cols={27} className="wl-cal-narrow" />
        </PointerField>
        <p className="wl-cal-legend" aria-hidden>
          Less <i data-step="0" /> <i data-step="1" /> <i data-step="2" /> <i data-step="3" /> <i data-glyph="" /> More
        </p>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- rules */

const RULES = [
  [
    "Pinned to a commit",
    "Every excerpt records the repository, the commit, the path and the lines. The code you quote can't change under the conversation.",
  ],
  [
    "Fetched by the server",
    "OpenHub reads quoted lines from GitHub itself. A post can't pass off code someone typed as a quote.",
  ],
  [
    "Public code only",
    "Only public repositories can be quoted. Private code never reaches posts, feeds or search, and your token never reaches the browser.",
  ],
];

function Rules() {
  return (
    <section className="wl-rules">
      <Kicker n="07">Trust</Kicker>
      <h2 className="wl-h2 wl-center">Quotes you can trust.</h2>
      <div className="wl-rules-grid">
        {RULES.map(([title, text]) => (
          <article key={title} className="wl-rule">
            <h3>{title}</h3>
            <p>{text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- finale */

function Finale() {
  return (
    <footer className="wl-finale">
      <p className="wl-finale-line">Come read with us.</p>
      <Calls center />
      <PointerField className="wl-giant">
        <span className="wl-giant-stroke" aria-hidden>
          OpenHub
        </span>
        <span className="wl-giant-fill" aria-hidden>
          OpenHub
        </span>
      </PointerField>
      <nav className="wl-foot" aria-label="More">
        <Link href="/explore">Explore</Link>
        <Link href="/explore/tours">Tours</Link>
        <Link href="/signin">Sign in</Link>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full load, so the proxy can set the browse cookie */}
        <a href="/?browse">Home feed</a>
      </nav>
    </footer>
  );
}
