"use client";

import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Buildings,
  CalendarBlank,
  Camera,
  CaretDown,
  CaretRight,
  ChatCircleDots,
  Check,
  CheckCircle,
  Clock,
  Copy,
  DotsThree,
  Envelope,
  Flag,
  Heart,
  House,
  ImageSquare,
  ListChecks,
  Lock,
  MagnifyingGlass,
  MapPin,
  Microphone,
  PaperPlaneTilt,
  PencilSimple,
  Phone,
  Plus,
  ShieldCheck,
  Sparkle,
  SpinnerGap,
  User,
  Users,
  Wallet,
  Warning,
  X,
} from "@phosphor-icons/react";
import Image from "next/image";
import { FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type {
  EvidencePhoto,
  EvidenceReview,
  SearchInterpretation,
  TimeBand,
  TravelMode,
} from "@/lib/nestly-ai";
import { registerWebPushToken } from "@/lib/firebase/client";

type Screen =
  | "welcome"
  | "search"
  | "parsing"
  | "results"
  | "listing"
  | "interest"
  | "auth"
  | "profile-setup"
  | "inbox"
  | "chat"
  | "post"
  | "post-basics"
  | "draft"
  | "live"
  | "dashboard"
  | "interest-detail"
  | "saved"
  | "profile"
  | "report"
  | "admin";

type Tab = "search" | "saved" | "inbox" | "profile";
type Journey = "seeker" | "poster" | "operations";

type ListingDraft = {
  id: string;
  draft: {
    title: string;
    locality: string;
    roomRentPaise: number;
    effectiveMonthlyPaise: number;
    moveIn: string;
    privateBath: boolean;
    privateBalcony: boolean;
    furnished?: boolean;
    photos?: string[];
    evidenceReview?: EvidenceReview;
  };
};

type ListingData = {
  id: string;
  area: string;
  locality: string;
  title: string;
  rent: number;
  effective: number;
  deposit: string;
  moveIn: string;
  room: string;
  bath: string;
  balcony: string;
  household: string;
  commute: string;
  distanceKm: number;
  commuteMinutes: number;
  confirmed: string;
  fit: number;
  scene: string;
  tags: string[];
  rules: string[];
  description: string;
  furnished: boolean;
  privateBath: boolean;
  privateBalcony: boolean;
  status: string;
  views: number;
  ownerId?: string;
  photos?: string[];
  videoUrl?: string;
  sourceText?: string;
  evidenceReview?: EvidenceReview;
};

type CommuteResult = {
  anchorLabel: string;
  listingLabel: string;
  distanceKm: number;
  durationMinutes: number;
  mode: TravelMode;
  timeBand: TimeBand;
  provider: "mapbox" | "estimated";
  privacy: "approximate";
  note: string;
};

type ServerSearchMatch = {
  listingId: string;
  fit: number;
  passes: boolean;
  commute?: CommuteResult;
  explanation: string;
};

type PilotProfile = {
  id: string;
  display_name: string;
  role: "seeker" | "poster" | "admin";
  workplace?: string | null;
  budget_paise?: number | null;
  move_in?: string | null;
  bio?: string | null;
  preferences_json?: string | null;
};

type PilotInterest = {
  id: string;
  listing_id: string;
  seeker_id: string;
  message: string;
  move_in: string;
  workplace: string;
  budget_paise: number;
  status: string;
  listing_title?: string;
  listing_area?: string;
  seeker_name?: string;
};

type PilotMessage = {
  id: string;
  interest_id: string;
  sender_id: string;
  sender_name?: string;
  body: string;
  created_at: number;
};

type PilotVisit = {
  id: string;
  interest_id: string;
  proposed_by: string;
  starts_at: number;
  status: string;
};

type PilotReport = {
  id: string;
  reporter_id: string;
  subject_type: string;
  subject_id: string;
  category: string;
  description?: string;
  priority: string;
  status: string;
  created_at: number;
};

type PilotSettings = {
  preferences: string[];
  alerts: {
    messages: boolean;
    visits: boolean;
    listingFreshness: boolean;
  };
  privacy: {
    profileDiscoverable: boolean;
    preciseWorkplace: boolean;
  };
};

type PilotNotification = {
  id: string;
  kind: string;
  title: string;
  body: string;
  read_at?: number | null;
  created_at: number;
  target_id?: string | null;
};

type ActivityData = {
  messages: PilotMessage[];
  notifications: PilotNotification[];
  unreadCount: number;
  serverTime: number;
};

type MoveInExtra = {
  id: string;
  listing_id: string;
  seller_id: string;
  title: string;
  description: string;
  condition: "new" | "like_new" | "good" | "fair";
  price_paise: number;
  photo_url?: string | null;
  status: "available" | "reserved" | "sold" | "withdrawn";
  reserved_by?: string | null;
  listing_title?: string;
  seller_name?: string;
};

type BootstrapData = {
  profile: PilotProfile;
  listings: ListingData[];
  ownedListings: ListingData[];
  saved: string[];
  interests: PilotInterest[];
  messages: PilotMessage[];
  visits: PilotVisit[];
  reports: PilotReport[];
  drafts: Array<ListingDraft & { status?: string }>;
  settings: PilotSettings;
  savedSearches: Array<{ id: string; query: string; filters_json: string }>;
  notifications: PilotNotification[];
  extras: MoveInExtra[];
  dashboard: {
    views: number;
    interests: number;
    visits: number;
  };
};

type ListingBasics = {
  locality: string;
  roomType: string;
  availableFrom: string;
  posterRelationship: string;
};

const searchPrompt = "";
const LAST_JOURNEY_KEY = "nestloop:last-journey";

function cx(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

async function apiAction<T>(payload: Record<string, unknown>): Promise<T> {
  const response = await fetch("/api/v1", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(result.error ?? "Nestly could not complete that action.");
  }
  return result;
}

async function apiBootstrap(actorId: string): Promise<BootstrapData> {
  const response = await fetch(`/api/v1?actor=${encodeURIComponent(actorId)}`, {
    cache: "no-store",
  });
  const result = (await response.json()) as BootstrapData & { error?: string };
  if (!response.ok) {
    throw new Error(result.error ?? "Nestly data could not be loaded.");
  }
  return result;
}

async function apiActivity(actorId: string, since: number): Promise<ActivityData> {
  const response = await fetch(
    `/api/v1?actor=${encodeURIComponent(actorId)}&since=${encodeURIComponent(since)}`,
    { cache: "no-store" },
  );
  const result = (await response.json()) as ActivityData & { error?: string };
  if (!response.ok) throw new Error(result.error ?? "Nestly activity could not be loaded.");
  return result;
}

function money(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

function extractPosterBasics(sourceText: string) {
  const locality = sourceText.match(
    /\b(?:in|near|at)\s+([A-Za-z][A-Za-z\s-]{1,40}?)(?=\s+(?:from|for|with|starting|available)\b|[,.])/i,
  )?.[1]?.trim();
  const availableFrom = sourceText.match(
    /\b(?:available\s+from|from|starting)\s+(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?:\s+\d{2,4})?)/i,
  )?.[1]?.trim();
  return { locality: locality ?? "", availableFrom: availableFrom ?? "" };
}

function hasUnknownMonthlyCosts(listing: ListingData) {
  if (listing.effective > listing.rent) return false;
  const details = `${listing.description} ${listing.sourceText ?? ""}`.toLowerCase();
  const mentionsCosts = /\b(?:utilit(?:y|ies)|maintenance|monthly costs?|other charges?)\b/.test(details);
  const saysIncluded = /(?:utilit(?:y|ies)|maintenance|monthly costs?|other charges?).{0,18}\bincluded\b|\binclusive of\b/.test(details);
  return mentionsCosts && !saysIncluded;
}

function monthlyPriceSummary(listing: ListingData) {
  if (listing.effective > listing.rent) {
    return `${money(listing.effective)} total / month`;
  }
  if (hasUnknownMonthlyCosts(listing)) {
    return `${money(listing.rent)} rent + costs not provided`;
  }
  return `${money(listing.rent)} / month`;
}

function hasCompleteProfile(profile?: PilotProfile) {
  return Boolean(
    profile?.display_name?.trim() &&
      profile.workplace?.trim() &&
      profile.move_in?.trim() &&
      profile.budget_paise &&
      profile.bio?.trim(),
  );
}

function listingImage(listing: ListingData, index = 0) {
  if (listing.photos?.[0]) return listing.photos[0];
  if (listing.sourceText?.trim()) return null;
  return index % 2 === 0
    ? "/assets/nestloop-room-sunlit.png"
    : "/assets/nestloop-room-quiet.png";
}

function ListingVisual({
  listing,
  index = 0,
  width,
  height,
  alt,
}: {
  listing: ListingData;
  index?: number;
  width: number;
  height: number;
  alt?: string;
}) {
  const src = listingImage(listing, index);
  return src ? (
    <Image
      src={src}
      alt={alt ?? listing.title}
      width={width}
      height={height}
      unoptimized
    />
  ) : (
    <div className="listing-photo-placeholder" role="img" aria-label="Photos not added yet">
      <ImageSquare size={26} weight="duotone" />
      <span>Photos not added yet</span>
    </div>
  );
}

function commuteSummary(listing: ListingData, commute?: CommuteResult) {
  const distanceKm = commute?.distanceKm ?? listing.distanceKm;
  const minutes = commute?.durationMinutes ?? listing.commuteMinutes;
  const anchor = commute?.anchorLabel ?? "Ecoworld";
  return `Approx. ${distanceKm.toFixed(1)} km from ${anchor} · ~${minutes} min`;
}

function Brand({ dark = false }: { dark?: boolean }) {
  return (
    <div className={cx("brand-lockup", dark && "brand-lockup-dark")}>
      <span className="brand-seal">n</span>
      <strong>Nestly</strong>
    </div>
  );
}

function Avatar({
  person = "ananya",
  size = "small",
}: {
  person?: "ananya" | "rahul";
  size?: "small" | "medium" | "large";
}) {
  return (
    <Image
      className={cx("avatar-photo", `avatar-${size}`)}
      src={
        person === "ananya"
          ? "/assets/ananya-rao.png"
          : "/assets/rahul-mehta.png"
      }
      alt={person === "ananya" ? "Ananya Rao" : "Rahul Mehta"}
      width={72}
      height={72}
      unoptimized
    />
  );
}

function ScreenHeader({
  title,
  onBack,
  dark = false,
  action,
}: {
  title?: string;
  onBack?: () => void;
  dark?: boolean;
  action?: ReactNode | false;
}) {
  return (
    <header className={cx("screen-header", dark && "screen-header-dark")}>
      <div className="header-side">
        {onBack ? (
          <button id="screen-back-button" className="icon-button" onClick={onBack} aria-label="Go back">
            <ArrowLeft size={20} weight="bold" />
          </button>
        ) : (
          <Brand dark={dark} />
        )}
      </div>
      {title && <strong className="screen-title">{title}</strong>}
      <div className="header-side header-side-right">
        {action === false ? null : action ?? <Avatar />}
      </div>
    </header>
  );
}

function BottomNav({
  active,
  navigate,
}: {
  active: Tab;
  navigate: (screen: Screen) => void;
}) {
  const items: Array<{
    tab: Tab;
    label: string;
    screen: Screen;
    icon: typeof MagnifyingGlass;
  }> = [
    { tab: "search", label: "Explore", screen: "results", icon: MagnifyingGlass },
    { tab: "saved", label: "Saved", screen: "saved", icon: Heart },
    { tab: "inbox", label: "Inbox", screen: "inbox", icon: ChatCircleDots },
    { tab: "profile", label: "Profile", screen: "profile", icon: User },
  ];
  return (
    <nav className="bottom-nav" aria-label="Primary mobile navigation">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            className={cx("bottom-nav-item", active === item.tab && "active")}
            key={item.tab}
            onClick={() => navigate(item.screen)}
          >
            <Icon size={21} weight={active === item.tab ? "fill" : "regular"} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

function Button({
  children,
  onClick,
  variant = "primary",
  icon,
  type = "button",
  disabled = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "ghost" | "coral" | "dark";
  icon?: ReactNode;
  type?: "button" | "submit";
  disabled?: boolean;
}) {
  return (
    <button
      className={cx("button", `button-${variant}`)}
      onClick={onClick}
      type={type}
      disabled={disabled}
    >
      {icon}
      <span>{children}</span>
      {variant === "primary" && <ArrowRight size={17} weight="bold" />}
    </button>
  );
}

function Chip({
  children,
  selected = false,
  onClick,
}: {
  children: ReactNode;
  selected?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      className={cx("chip", selected && "chip-selected")}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function Notice({
  icon,
  title,
  body,
  tone = "moss",
}: {
  icon: ReactNode;
  title: string;
  body: string;
  tone?: "moss" | "coral" | "ivory";
}) {
  return (
    <div className={cx("notice", `notice-${tone}`)}>
      <span className="notice-icon">{icon}</span>
      <div>
        <strong>{title}</strong>
        <p>{body}</p>
      </div>
    </div>
  );
}

function WelcomeScreen({
  startJourney,
  resumeJourney,
}: {
  startJourney: (journey: Journey, initialScreen?: Screen) => void;
  resumeJourney: () => void;
}) {
  return (
    <div className="screen botanical-screen welcome-screen">
      <div className="welcome-top">
        <Brand />
        <div className="welcome-copy">
          <h1>Make your next move feel more certain.</h1>
          <p>
            Find a room inside a real household, or fill a room in the home you
            already share.
          </p>
        </div>
      </div>
      <div className="welcome-actions">
        <span className="section-kicker">What would you like to do?</span>
        <button
          aria-label="Start finding a room"
          className="job-card job-card-light"
          onClick={() => startJourney("seeker")}
        >
          <span className="job-icon">
            <MagnifyingGlass size={27} weight="duotone" />
          </span>
          <span>
            <strong>Find a room</strong>
            <small>Describe the room, commute and household that suit you.</small>
          </span>
          <ArrowRight size={20} />
        </button>
        <button
          aria-label="Start posting a room"
          className="job-card"
          onClick={() => startJourney("poster")}
        >
          <span className="job-icon">
            <House size={27} weight="duotone" />
          </span>
          <span>
            <strong>Post a room</strong>
            <small>Post a vacancy from your existing social post.</small>
          </span>
          <ArrowRight size={20} />
        </button>
        <button className="text-link" onClick={resumeJourney}>
          I already have an account
        </button>
      </div>
    </div>
  );
}

function SearchScreen({
  go,
  prompt,
  setPrompt,
  onParse,
}: {
  go: (screen: Screen) => void;
  prompt: string;
  setPrompt: (value: string) => void;
  onParse: () => Promise<void>;
}) {
  const [listening, setListening] = useState(false);
  const [speechMessage, setSpeechMessage] = useState("");

  function startListening() {
    type SpeechEvent = {
      results: ArrayLike<{
        0: { transcript: string };
        isFinal: boolean;
      }>;
    };
    type SpeechRecognizer = {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      onresult: ((event: SpeechEvent) => void) | null;
      onend: (() => void) | null;
      onerror: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    type SpeechConstructor = new () => SpeechRecognizer;
    const speechWindow = window as Window & {
      SpeechRecognition?: SpeechConstructor;
      webkitSpeechRecognition?: SpeechConstructor;
    };
    const Constructor =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Constructor) {
      setSpeechMessage(
        "Voice input is not supported by this browser. You can still type your search.",
      );
      return;
    }
    const recognition = new Constructor();
    recognition.lang = "en-IN";
    recognition.interimResults = true;
    recognition.continuous = false;
    const startingText = prompt.trim();
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      setPrompt([startingText, transcript].filter(Boolean).join(" "));
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = () => {
      setListening(false);
      setSpeechMessage("Voice input stopped. Please try again or continue typing.");
    };
    setSpeechMessage("");
    setListening(true);
    recognition.start();
  }

  return (
    <div className="screen botanical-screen">
      <ScreenHeader onBack={() => go("welcome")} dark action={false} />
      <main className="prompt-page">
        <div className="sparkle-orb">
          <Sparkle size={30} weight="fill" />
        </div>
        <h1>Tell Nestly what you’re looking for</h1>
        <p>Write it naturally. You can edit everything we understand.</p>
        <label className="prompt-card">
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            aria-label="Describe the room you are looking for"
            placeholder="For example: I need a furnished private room under ₹22,000 near Ecoworld, preferably with good sunlight."
          />
          <button
            type="button"
            className={cx("voice-button", listening && "voice-button-listening")}
            onClick={startListening}
            aria-label={listening ? "Listening for room requirements" : "Describe requirements by voice"}
          >
            <Microphone size={20} weight={listening ? "fill" : "duotone"} />
          </button>
        </label>
        {speechMessage && <p className="speech-message">{speechMessage}</p>}
        <Button
          onClick={() => void onParse()}
          icon={<Sparkle size={18} weight="fill" />}
          disabled={prompt.trim().length < 12}
        >
          Understand my search
        </Button>
      </main>
    </div>
  );
}

function ParsingScreen({
  go,
  prompt,
}: {
  go: (screen: Screen) => void;
  prompt: string;
}) {
  const [done, setDone] = useState(0);
  useEffect(() => {
    const timers = [550, 1100, 1650, 2200].map((time, index) =>
      window.setTimeout(() => setDone(index + 1), time),
    );
    const finish = window.setTimeout(() => go("results"), 2800);
    return () => {
      timers.forEach(window.clearTimeout);
      window.clearTimeout(finish);
    };
  }, [go]);
  const steps = [
    ["Reading your room needs", ListChecks],
    ["Checking total monthly cost", Wallet],
    ["Matching commute and household rhythm", MapPin],
    ["Confirming recent availability", ShieldCheck],
  ] as const;
  return (
    <div className="screen botanical-screen">
      <ScreenHeader dark action={<Avatar />} />
      <main className="loading-page">
        <span className="section-kicker">AI search</span>
        <h1>
          Understanding
          <br />
          your search
        </h1>
        <div className="compact-query">
          <MagnifyingGlass size={17} />
          <span>{prompt}</span>
        </div>
        <div className="loading-steps">
          {steps.map(([label, Icon], index) => (
            <div
              className={cx("loading-step", done > index && "loading-step-done")}
              key={label}
            >
              <Icon size={18} />
              <span>{label}</span>
              {done > index ? (
                <CheckCircle size={19} weight="fill" />
              ) : (
                <SpinnerGap className="spin" size={19} />
              )}
            </div>
          ))}
        </div>
        <p className="loading-footnote">This usually takes a moment.</p>
      </main>
      <BottomNav active="search" navigate={go} />
    </div>
  );
}

function ResultsScreen({
  go,
  listings,
  savedIds,
  toggleSaved,
  openListing,
  saveSearch,
  interpretation,
}: {
  go: (screen: Screen) => void;
  listings: ListingData[];
  savedIds: string[];
  toggleSaved: (listingId: string) => void;
  openListing: (listingId: string, commute?: CommuteResult, fit?: number) => void;
  saveSearch: (criteria?: {
    mustHaves: string[];
    preferences: string[];
    commuteAnchor?: string;
    travelMode?: TravelMode;
    timeBand?: TimeBand;
  }) => Promise<void>;
  interpretation: SearchInterpretation | null;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mustHaves, setMustHaves] = useState(
    interpretation?.mustHaves ?? [],
  );
  const [preferences, setPreferences] = useState(
    interpretation?.preferences ?? [],
  );
  const [enabledFilters, setEnabledFilters] = useState(
    () => new Set(interpretation?.mustHaves ?? []),
  );
  const [commuteAnchor, setCommuteAnchor] = useState(
    interpretation?.commuteAnchor?.label ?? "",
  );
  const [selectedTravelMode, setSelectedTravelMode] = useState<TravelMode>(
    interpretation?.travelMode ?? "driving",
  );
  const [selectedTimeBand, setSelectedTimeBand] = useState<TimeBand>(
    interpretation?.timeBand ?? "now",
  );
  const [searchSnapshot, setSearchSnapshot] = useState<{
    key: string;
    results: ServerSearchMatch[];
  }>({ key: "", results: [] });
  const [criterionEditor, setCriterionEditor] = useState<{
    original?: string;
    sourceGroup: "must" | "preference";
    targetGroup: "must" | "preference";
    value: string;
  } | null>(null);

  const candidateListings = useMemo(
    () => listings,
    [listings],
  );

  const anchorLabel = commuteAnchor.trim();
  const travelMode = selectedTravelMode;
  const timeBand = selectedTimeBand;
  const candidateIds = candidateListings.map((listing) => listing.id).join(",");
  const activeMustHaves = useMemo(() => [...enabledFilters], [enabledFilters]);
  const searchRequestKey = `${candidateIds}|${activeMustHaves.join("|")}|${preferences.join("|")}|${anchorLabel}|${travelMode}|${timeBand}|${interpretation?.budgetRupees ?? ""}`;
  const commuteLoading =
    Boolean(candidateListings.length) && searchSnapshot.key !== searchRequestKey;

  useEffect(() => {
    let active = true;
    if (!candidateListings.length) {
      return;
    }
    void apiAction<{ results: ServerSearchMatch[] }>({
      action: "search.results",
      actorId: "demo-seeker",
      mustHaves: activeMustHaves,
      preferences,
      maxBudgetPaise: interpretation?.budgetRupees
        ? interpretation.budgetRupees * 100
        : undefined,
      commuteAnchor: anchorLabel || undefined,
      travelMode,
      timeBand,
      limit: 50,
    }).then((result) => {
      if (active) setSearchSnapshot({ key: searchRequestKey, results: result.results });
    }).catch(() => {
      if (active) setSearchSnapshot({ key: searchRequestKey, results: [] });
    });
    return () => {
      active = false;
    };
  }, [
    anchorLabel,
    candidateIds,
    candidateListings,
    searchRequestKey,
    timeBand,
    travelMode,
    activeMustHaves,
    preferences,
    interpretation?.budgetRupees,
  ]);

  function toggleMustHave(item: string) {
    const next = new Set(enabledFilters);
    if (next.has(item)) next.delete(item);
    else next.add(item);
    setEnabledFilters(next);
  }

  const listingById = new Map(candidateListings.map((listing) => [listing.id, listing]));
  const visibleListings =
    searchSnapshot.key === searchRequestKey
      ? searchSnapshot.results.flatMap((match) => {
          const listing = listingById.get(match.listingId);
          if (!listing) return [];
          return [{
            listing: {
              ...listing,
              fit: match.fit,
              distanceKm: match.commute?.distanceKm ?? 0,
              commuteMinutes: match.commute?.durationMinutes ?? 0,
            },
            commute: match.commute,
            explanation: match.explanation,
          }];
        })
      : [];

  function openCriterionEditor(
    sourceGroup: "must" | "preference",
    original?: string,
  ) {
    setCriterionEditor({
      original,
      sourceGroup,
      targetGroup: sourceGroup,
      value: original ?? "",
    });
  }

  function removeCriterion() {
    if (!criterionEditor?.original) {
      setCriterionEditor(null);
      return;
    }
    setMustHaves((current) =>
      current.filter((item) => item !== criterionEditor.original),
    );
    setPreferences((current) =>
      current.filter((item) => item !== criterionEditor.original),
    );
    setEnabledFilters((current) => {
      const next = new Set(current);
      next.delete(criterionEditor.original!);
      return next;
    });
    setCriterionEditor(null);
  }

  function saveCriterion() {
    if (!criterionEditor) return;
    const nextValue = criterionEditor.value.trim();
    if (!nextValue) return;
    const original = criterionEditor.original;
    setMustHaves((current) => {
      const withoutOriginal = original
        ? current.filter((item) => item !== original)
        : current;
      return criterionEditor.targetGroup === "must" &&
        !withoutOriginal.includes(nextValue)
        ? [...withoutOriginal, nextValue]
        : withoutOriginal;
    });
    setPreferences((current) => {
      const withoutOriginal = original
        ? current.filter((item) => item !== original)
        : current;
      return criterionEditor.targetGroup === "preference" &&
        !withoutOriginal.includes(nextValue)
        ? [...withoutOriginal, nextValue]
        : withoutOriginal;
    });
    setEnabledFilters((current) => {
      const next = new Set(current);
      if (original) next.delete(original);
      if (criterionEditor.targetGroup === "must") next.add(nextValue);
      return next;
    });
    setCriterionEditor(null);
  }

  return (
    <div className="screen ivory-screen">
      <ScreenHeader action={<Avatar />} />
      <main className="results-page content-with-nav">
        <span className="section-kicker">Your search</span>
        <h1>Here’s what I understood</h1>
        <section className="summary-card">
          <div className="criteria-heading">
            <span className="micro-label">Must have</span>
            <small>Filters results</small>
          </div>
          {mustHaves.map((item) => (
            <div className="summary-row" key={item}>
              <button
                className="criterion-main"
                onClick={() => toggleMustHave(item)}
                aria-pressed={enabledFilters.has(item)}
              >
                {enabledFilters.has(item) ? (
                  <Check size={15} weight="bold" />
                ) : (
                  <Plus size={15} />
                )}
                <span>{item}</span>
              </button>
              <button
                className="criterion-edit"
                onClick={() => openCriterionEditor("must", item)}
                aria-label={`Edit must-have: ${item}`}
              >
                <PencilSimple size={14} />
              </button>
            </div>
          ))}
          <button
            className="add-criterion"
            onClick={() => openCriterionEditor("must")}
          >
            <Plus size={14} /> Add must-have
          </button>
          <div className="criteria-heading summary-gap">
            <span className="micro-label">Preferences</span>
            <small>Improves ranking</small>
          </div>
          {preferences.map((item) => (
            <div className="summary-row" key={item}>
              <button
                className="criterion-main"
                onClick={() => openCriterionEditor("preference", item)}
              >
                <Sparkle size={15} />
                <span>{item}</span>
              </button>
              <button
                className="criterion-edit"
                onClick={() => openCriterionEditor("preference", item)}
                aria-label={`Edit preference: ${item}`}
              >
                <PencilSimple size={14} />
              </button>
            </div>
          ))}
          <button
            className="add-criterion"
            onClick={() => openCriterionEditor("preference")}
          >
            <Plus size={14} /> Add preference
          </button>
          <button className="edit-search" onClick={() => go("search")}>
            <PencilSimple size={15} /> Edit original search
          </button>
        </section>
        <section className="inline-commute" aria-label="Commute preferences">
          <div className="inline-commute-heading">
            <div>
              <span className="micro-label">Commute</span>
              <strong>{anchorLabel ? `Comparing from ${anchorLabel}` : "Add a destination"}</strong>
            </div>
            {anchorLabel && (
              <span className="commute-live-state">
                {commuteLoading ? "Calculating…" : "Applied"}
              </span>
            )}
          </div>
          <label className="inline-commute-anchor">
            <span>Office, landmark or locality</span>
            <input
              value={commuteAnchor}
              onChange={(event) => setCommuteAnchor(event.target.value)}
              placeholder="For example, Ecoworld"
            />
          </label>
          <div className="inline-commute-options">
            <label>
              <span>Travel by</span>
              <select
                value={selectedTravelMode}
                onChange={(event) =>
                  setSelectedTravelMode(event.target.value as TravelMode)
                }
              >
                <option value="driving">Car / cab</option>
                <option value="transit">Public transit</option>
                <option value="walking">Walking</option>
                <option value="cycling">Cycling</option>
              </select>
            </label>
            <label>
              <span>Time</span>
              <select
                value={selectedTimeBand}
                onChange={(event) =>
                  setSelectedTimeBand(event.target.value as TimeBand)
                }
              >
                <option value="now">Now</option>
                <option value="morning">Morning peak</option>
                <option value="evening">Evening peak</option>
                <option value="off_peak">Off-peak</option>
              </select>
            </label>
          </div>
          <small className="commute-privacy-copy">
            Nestly uses an approximate destination, never your exact workplace address.
          </small>
        </section>
        <div className="results-heading">
          <div>
            <span className="section-kicker">Best matches</span>
            <h2>
              {visibleListings.length} strong matches
              {anchorLabel ? ` near ${anchorLabel}` : ""}
            </h2>
            <small className="routing-status">
              {commuteLoading
                ? "Calculating travel times…"
                : `${travelMode.replace("_", " ")} · ${timeBand.replace("_", " ")}`}
            </small>
          </div>
          <button className="icon-button" onClick={() => setFiltersOpen(true)}>
            <ListChecks size={20} />
          </button>
        </div>
        <div className="match-list">
          {visibleListings.length === 0 && (
            <Notice
              icon={<MagnifyingGlass size={18} />}
              title={candidateListings.length ? "No exact matches with every active filter" : "No live rooms yet"}
              body={candidateListings.length ? "Turn off one must-have or save the search for new vacancies." : "Save your search and Nestly will notify you when a household publishes a room."}
              tone="ivory"
            />
          )}
          {visibleListings.map(({ listing: match, commute, explanation }, index) => (
            <article className="match-card" key={match.id}>
              <button
                aria-label={`View ${match.title}`}
                className="match-image"
                onClick={() => openListing(match.id, commute, match.fit)}
              >
                <ListingVisual listing={match} index={index} width={353} height={210} />
                <span>{match.fit} % fit</span>
              </button>
              <div className="match-copy">
                <div className="match-location-row">
                  <span className="micro-label">{match.area}</span>
                  {match.sourceText?.trim() && <span className="new-listing-badge">New</span>}
                </div>
                <button
                  className="match-title"
                  onClick={() => openListing(match.id, commute, match.fit)}
                >
                  {match.title}
                </button>
                <p>
                  <strong>{monthlyPriceSummary(match)}</strong>
                </p>
                <div className="match-tags">
                  <span>{match.room.split(",")[0]}</span>
                  <span>{match.furnished ? "Furnished" : "Unfurnished"}</span>
                </div>
                {anchorLabel && (
                  <span className="commute-meta">
                    <MapPin size={13} weight="fill" />
                    {commuteSummary(match, commute)}
                  </span>
                )}
                <span className="match-explanation">
                  <Sparkle size={12} weight="fill" /> {explanation}
                </span>
              </div>
              <button
                className={cx("save-float", savedIds.includes(match.id) && "saved")}
                onClick={() => toggleSaved(match.id)}
                aria-label={savedIds.includes(match.id) ? "Remove saved room" : "Save room"}
              >
                <Heart size={18} weight={savedIds.includes(match.id) ? "fill" : "regular"} />
              </button>
            </article>
          ))}
        </div>
      </main>
      <BottomNav active="search" navigate={go} />
      {filtersOpen && (
        <div className="sheet-scrim" onClick={() => setFiltersOpen(false)}>
          <section className="bottom-sheet filter-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="sheet-title-row">
              <div>
                <span className="micro-label">Tune your search</span>
                <h2>
                  {visibleListings.length
                    ? `Refine ${visibleListings.length} ${visibleListings.length === 1 ? "match" : "matches"}`
                    : "Adjust your must-haves"}
                </h2>
              </div>
              <button className="icon-button" onClick={() => setFiltersOpen(false)}>
                <X size={18} />
              </button>
            </div>
            {mustHaves.map((item) => (
              <label className="toggle-row" key={item}>
                <span>{item}</span>
                <input
                  type="checkbox"
                  checked={enabledFilters.has(item)}
                  onChange={() => toggleMustHave(item)}
                />
              </label>
            ))}
            <Button onClick={() => setFiltersOpen(false)}>
              Update results
            </Button>
            <Button
              variant="ghost"
              onClick={() =>
                void saveSearch({
                  mustHaves,
                  preferences,
                  commuteAnchor,
                  travelMode: selectedTravelMode,
                  timeBand: selectedTimeBand,
                })
              }
            >
              Save this search
            </Button>
          </section>
        </div>
      )}
      {criterionEditor && (
        <div className="sheet-scrim" onClick={() => setCriterionEditor(null)}>
          <section
            className="bottom-sheet criterion-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Edit search criterion"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sheet-handle" />
            <div className="sheet-title-row">
              <div>
                <span className="micro-label">
                  {criterionEditor.original ? "Edit criterion" : "Add criterion"}
                </span>
                <h2>What matters for this move?</h2>
              </div>
              <button
                className="icon-button"
                onClick={() => setCriterionEditor(null)}
                aria-label="Close criterion editor"
              >
                <X size={18} />
              </button>
            </div>
            <label className="criterion-input">
              <span>Requirement</span>
              <input
                autoFocus
                value={criterionEditor.value}
                onChange={(event) =>
                  setCriterionEditor({
                    ...criterionEditor,
                    value: event.target.value,
                  })
                }
                placeholder="For example, within 3 km of Ecoworld"
              />
            </label>
            <span className="field-label">Use as</span>
            <div className="criterion-type">
              <button
                className={criterionEditor.targetGroup === "must" ? "active" : ""}
                onClick={() =>
                  setCriterionEditor({
                    ...criterionEditor,
                    targetGroup: "must",
                  })
                }
              >
                <CheckCircle size={16} /> Must-have
                <small>Filters results</small>
              </button>
              <button
                className={
                  criterionEditor.targetGroup === "preference" ? "active" : ""
                }
                onClick={() =>
                  setCriterionEditor({
                    ...criterionEditor,
                    targetGroup: "preference",
                  })
                }
              >
                <Sparkle size={16} /> Preference
                <small>Improves ranking</small>
              </button>
            </div>
            <Button disabled={!criterionEditor.value.trim()} onClick={saveCriterion}>
              {criterionEditor.original ? "Save change" : "Add to search"}
            </Button>
            {criterionEditor.original && (
              <button className="remove-criterion" onClick={removeCriterion}>
                Remove from search
              </button>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function ListingScreen({
  go,
  listing,
  saved,
  toggleSaved,
  commute,
  extras,
  reserveExtra,
  beginInterest,
}: {
  go: (screen: Screen) => void;
  listing: ListingData;
  saved: boolean;
  toggleSaved: () => void;
  commute?: CommuteResult;
  extras: MoveInExtra[];
  reserveExtra: (extraId: string) => Promise<void>;
  beginInterest: () => void;
}) {
  const [tab, setTab] = useState<"room" | "home" | "household">("room");
  const additionalMonthly = Math.max(listing.effective - listing.rent, 0);
  return (
    <div className="screen ivory-screen">
      <div className="listing-hero">
        <ListingVisual listing={listing} width={393} height={280} />
        <button className="photo-back" onClick={() => go("results")}>
          <ArrowLeft size={19} weight="bold" />
        </button>
        <button className="photo-save" onClick={toggleSaved}>
          <Heart size={19} weight={saved ? "fill" : "regular"} />
        </button>
        <span className="photo-count">
          <ImageSquare size={14} /> 1 / {Math.max(listing.photos?.length ?? 0, 1)}
        </span>
      </div>
      <main className="listing-page">
        <span className="micro-label">{listing.room.split(",")[0]} · {listing.locality}</span>
        <h1>{listing.title}</h1>
        <p className="listing-price">
          <strong>{monthlyPriceSummary(listing)}</strong>
        </p>
        <div className="listing-badges">
          {listing.fit > 0 && <span><Sparkle size={14} /> {listing.fit}% fit</span>}
          <span><ShieldCheck size={14} /> {listing.confirmed}</span>
        </div>
        <div className="segmented-control">
          {(["room", "home", "household"] as const).map((item) => (
            <button
              className={tab === item ? "active" : ""}
              key={item}
              onClick={() => setTab(item)}
            >
              {item[0].toUpperCase() + item.slice(1)}
            </button>
          ))}
        </div>
        {tab === "room" && (
          <>
            <div className="fact-list">
              {[
                [listing.room, "Private sleeping space"],
                [listing.furnished ? "Furnished" : "Unfurnished", "Room furnishing"],
                [listing.bath, "Bathroom arrangement"],
                [listing.balcony, "Balcony access"],
              ].map(([title, detail], index) => {
                const icons = [House, Buildings, ShieldCheck, MapPin];
                const Icon = icons[index];
                return (
                  <div className="fact-row" key={title}>
                    <Icon size={19} weight="duotone" />
                    <div><strong>{title}</strong><small>{detail}</small></div>
                  </div>
                );
              })}
            </div>
            <section className="cost-summary">
              <span className="micro-label">Total monthly cost</span>
              <h2>{money(listing.effective)}</h2>
              <p>The amount to budget each month based on details supplied by the poster.</p>
              <div className="cost-breakdown">
                <div><span>Room rent</span><strong>{money(listing.rent)}</strong></div>
                {additionalMonthly > 0 && (
                  <div>
                    <span>Additional monthly costs</span>
                    <strong>{money(additionalMonthly)}</strong>
                    <small>Included in the total; itemisation not provided yet.</small>
                  </div>
                )}
                {additionalMonthly === 0 && /utilit|electric|maintenance/i.test(listing.sourceText ?? "") && (
                  <div className="cost-warning-row">
                    <span>Utilities or other charges</span>
                    <strong>Amount not provided</strong>
                    <small>Budget separately until the household confirms the amount.</small>
                  </div>
                )}
              </div>
              <div className="deposit-row">
                <span><small>One-time payment</small>Security deposit</span>
                <strong>{listing.deposit}</strong>
              </div>
            </section>
          </>
        )}
        {tab === "home" && (
          <div className="detail-stack">
            <Notice
              icon={<Buildings size={20} />}
              title={listing.area}
              body={listing.description}
            />
            <div className="detail-row"><span>Move-in</span><strong>{listing.moveIn}</strong></div>
            {commute && (
              <>
                <div className="detail-row">
                  <span>Distance & commute</span>
                  <strong>{commuteSummary(listing, commute)}</strong>
                </div>
                <Notice
                  icon={<Lock size={18} />}
                  title={`${commute.provider === "mapbox" ? "Routed" : "Estimated"} · ${commute.mode.replace("_", " ")}`}
                  body={commute.note}
                  tone="ivory"
                />
              </>
            )}
          </div>
        )}
        {tab === "household" && (
          <section className="household-section">
            <div className="household-summary">
              <span className="household-icon"><Users size={22} weight="duotone" /></span>
              <div>
                <span className="micro-label">Current household</span>
                <h2>{listing.household}</h2>
                <p>Shared by the poster. Member names and contact details stay private until interest is accepted.</p>
              </div>
            </div>
            <div className="household-details">
              <div><span>Home rhythm</span><strong>{listing.rules[0] ?? "Not provided"}</strong></div>
              <div><span>Smoking</span><strong>{listing.rules.some((rule) => rule.toLowerCase().includes("smok")) ? "Non-smoking home" : "Not provided"}</strong></div>
              <div><span>Shared responsibilities</span><strong>{listing.rules.find((rule) => /clean|chore|reset/i.test(rule)) ?? "Not provided"}</strong></div>
            </div>
            <Notice
              icon={<ShieldCheck size={18} />}
              title={listing.confirmed}
              body="Household information is poster-supplied. Ask questions in chat before arranging a visit."
              tone="ivory"
            />
          </section>
        )}
        {extras.length > 0 && (
          <section className="move-in-extras">
            <div className="section-title-row">
              <h2>Move-in extras</h2>
              <span>Optional · sold by the household</span>
            </div>
            <p>Useful items the outgoing resident can leave ready for your move.</p>
            {extras.map((extra) => {
              const reservedForSeeker =
                extra.status === "reserved" && extra.reserved_by === "demo-seeker";
              return (
                <article className="move-in-extra-card" key={extra.id}>
                  <span className="move-in-extra-icon"><House size={19} weight="duotone" /></span>
                  <div>
                    <strong>{extra.title}</strong>
                    <small>{extra.condition.replaceAll("_", " ")} · {extra.description || "Ready for handover"}</small>
                  </div>
                  <strong>{money(extra.price_paise / 100)}</strong>
                  <button
                    disabled={extra.status !== "available"}
                    onClick={() => void reserveExtra(extra.id)}
                  >
                    {reservedForSeeker
                      ? "Reserved for you"
                      : extra.status === "available"
                        ? "Reserve"
                        : extra.status}
                  </button>
                </article>
              );
            })}
            <small className="extras-disclaimer">Nestly only helps both people coordinate. Payment and item inspection happen directly during handover.</small>
          </section>
        )}
      </main>
      <div className="sticky-action-bar">
        <button className="button button-secondary" onClick={toggleSaved}>
          <Heart size={19} weight={saved ? "fill" : "regular"} /> Save
        </button>
        <Button onClick={beginInterest}>I’m interested</Button>
      </div>
    </div>
  );
}

function InterestScreen({
  go,
  onSent,
  listingId,
  profile,
}: {
  go: (screen: Screen) => void;
  onSent: () => void;
  listingId: string;
  profile?: PilotProfile;
}) {
  const [message, setMessage] = useState("");
  const defaultMessage =
    "I’m interested in this home and would like to connect with the household.";
  return (
    <div className="screen listing-backdrop">
      <div className="dimmed-room">
        <Image src="/assets/nestloop-room-sunlit.png" alt="" width={393} height={280} unoptimized />
      </div>
      <section className="bottom-sheet interest-sheet">
        <div className="sheet-handle" />
        <h1>Review and send</h1>
        <p>The household will receive your profile. Add a note only if you want to.</p>
        <div className="identity-line">
          <Avatar size="medium" />
          <div><strong>{profile?.display_name ?? "Ananya Rao"}</strong><small>Profile ready to share</small></div>
          <button onClick={() => go("profile-setup")}>Edit</button>
        </div>
        <div className="interest-profile-preview">
          <div><MapPin size={16} /><span>Work or study</span><strong>{profile?.workplace ?? "Ecoworld"}</strong></div>
          <div><CalendarBlank size={16} /><span>Move-in</span><strong>{profile?.move_in ?? "10 Aug"}</strong></div>
          <div><Wallet size={16} /><span>Budget</span><strong>{money((profile?.budget_paise ?? 2200000) / 100)}</strong></div>
          <div><Users size={16} /><span>About</span><strong>{profile?.bio ?? "Easygoing, tidy and communicative"}</strong></div>
        </div>
        <label className="field-label">Optional note</label>
        <textarea
          className="form-textarea"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Anything specific you’d like the household to know?"
        />
        <Button
          onClick={async () => {
            await apiAction({
              action: "interest.send",
              actorId: "demo-seeker",
              listingId,
              message: message.trim() || defaultMessage,
              moveIn: profile?.move_in ?? "2026-08-10",
              workplace: profile?.workplace ?? "Ecoworld, Bellandur",
              budgetPaise: profile?.budget_paise ?? 2200000,
            });
            onSent();
            go("inbox");
          }}
        >
          Send profile & interest
        </Button>
      </section>
    </div>
  );
}

function AuthScreen({
  go,
  onError,
  afterAuth,
  actorId,
}: {
  go: (screen: Screen) => void;
  onError: (message: string) => void;
  afterAuth: Screen;
  actorId: string;
}) {
  const [mode, setMode] = useState<"phone" | "email">("phone");
  const [value, setValue] = useState("98765 43210");
  const [challengeId, setChallengeId] = useState("");
  const [code, setCode] = useState("2468");
  const [busy, setBusy] = useState(false);

  async function continueAuth() {
    setBusy(true);
    try {
      if (!challengeId) {
        const result = await apiAction<{ challengeId: string; demoCode: string }>({
          action: "auth.request-code",
          actorId,
          destination: mode === "phone" ? `+91${value.replace(/\s/g, "")}` : value,
        });
        setChallengeId(result.challengeId);
        setCode(result.demoCode);
      } else {
        await apiAction({
          action: "auth.verify-code",
          actorId,
          challengeId,
          code,
        });
        go(afterAuth);
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen botanical-screen">
      <ScreenHeader onBack={() => go("welcome")} dark action={false} />
      <main className="auth-page">
        <h1>Save your progress</h1>
        <p>Sign in to save rooms, send interest and keep conversations in one place.</p>
        <div className="segmented-control dark-segmented">
          <button className={mode === "phone" ? "active" : ""} onClick={() => setMode("phone")}>
            <Phone size={16} /> Phone
          </button>
          <button className={mode === "email" ? "active" : ""} onClick={() => setMode("email")}>
            <Envelope size={16} /> Email
          </button>
        </div>
        <label className="auth-input">
          <span>{mode === "phone" ? "+91" : "Email"}</span>
          <input value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        {challengeId ? (
          <div className="code-row">
            {code.split("").map((digit, index) => <span key={`${digit}-${index}`}>{digit}</span>)}
          </div>
        ) : null}
        <Button
          onClick={() => void continueAuth()}
          disabled={busy}
        >
          {busy ? "Please wait…" : challengeId ? "Verify and continue" : "Send code"}
        </Button>
        <Notice
          icon={<Lock size={18} />}
          title="We use your contact details for account access only"
          body="Nothing is shown publicly without your permission."
        />
      </main>
    </div>
  );
}

function ProfileSetupScreen({
  go,
  onError,
  profile,
}: {
  go: (screen: Screen) => void;
  onError: (message: string) => void;
  profile?: PilotProfile;
}) {
  const [workplace, setWorkplace] = useState(profile?.workplace ?? "Ecoworld");
  const [bio, setBio] = useState(
    profile?.bio ??
      "I’m easygoing, keep shared spaces tidy, and value clear communication.",
  );

  async function saveProfile() {
    try {
      await apiAction({
        action: "profile.update",
        actorId: "demo-seeker",
        displayName: profile?.display_name ?? "Ananya Rao",
        workplace,
        budgetPaise: 2200000,
        moveIn: "2026-08-10",
        bio,
      });
      go("interest");
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not update the profile.");
    }
  }
  return (
    <div className="screen ivory-screen">
      <ScreenHeader onBack={() => go(hasCompleteProfile(profile) ? "interest" : "auth")} title="Nestly" action={<Avatar />} />
      <main className="form-page">
        <h1>Complete your profile</h1>
        <p>These details can be reused whenever you send interest.</p>
        <div className="two-col">
          <label className="select-field"><small>When do you plan to move?</small><strong>10 Aug</strong><CaretDown size={15} /></label>
          <label className="select-field"><small>Where do you work or study?</small><input value={workplace} onChange={(e) => setWorkplace(e.target.value)} /></label>
        </div>
        <label className="field-label">What’s your ideal budget?</label>
        <div className="budget-fields">
          <span>₹18k – ₹24k</span><span>Total monthly cost</span>
        </div>
        <label className="field-label">Introduce yourself in a few words</label>
        <textarea className="form-textarea" value={bio} onChange={(event) => setBio(event.target.value)} />
        <label className="field-label">What’s your preferred household?</label>
        <div className="chip-grid">
          {["Quiet evenings", "Social weekends", "Early mornings", "Flexible routine"].map((item, i) => (
            <Chip key={item} selected={i === 0}>{item}</Chip>
          ))}
        </div>
        <Button onClick={() => void saveProfile()}>Continue</Button>
        <Button variant="ghost" onClick={() => go("interest")}>Finish later</Button>
      </main>
    </div>
  );
}

function InboxScreen({
  go,
  interests,
  messages,
  openInterest,
  unreadCount,
}: {
  go: (screen: Screen) => void;
  interests: PilotInterest[];
  messages: PilotMessage[];
  openInterest: (interestId: string) => void;
  unreadCount: number;
}) {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const conversations = interests.map((interest, index) => {
        const threadMessages = messages.filter((message) => message.interest_id === interest.id);
        const latest = threadMessages.at(-1);
        return {
          id: interest.id,
          name: interest.listing_title ?? interest.seeker_name ?? "Nestly household",
          text: latest?.body ?? interest.message,
          time: latest ? new Date(latest.created_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "New",
          state: interest.status.replaceAll("_", " "),
          unread: unreadCount > 0 && index === 0,
        };
      });
  const visibleConversations =
    filter === "unread" ? conversations.filter((item) => item.unread) : conversations;
  return (
    <div className="screen botanical-screen">
      <ScreenHeader dark action={<Avatar />} />
      <main className="inbox-page content-with-nav">
        <h1>Conversations</h1>
        <div className="segmented-control glass-segmented">
          <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>All <span>{conversations.length}</span></button>
          <button className={filter === "unread" ? "active" : ""} onClick={() => setFilter("unread")}>Unread <span>{unreadCount}</span></button>
        </div>
        <div className="conversation-list">
          {visibleConversations.map(({ id, name, text, time, state }) => (
            <button className="conversation-row" key={id} onClick={() => openInterest(id)}>
              <span className="conversation-home-icon"><House size={20} weight="duotone" /></span>
              <div>
                <div className="conversation-name"><strong>{name}</strong><small>{time}</small></div>
                <p>{text}</p>
                <span className={cx(state === "closed" && "closed")}>{state}</span>
              </div>
            </button>
          ))}
        </div>
        {!visibleConversations.length && (
          <Notice
            icon={<ChatCircleDots size={18} />}
            title={filter === "unread" ? "No unread conversations" : "No conversations yet"}
            body={filter === "unread" ? "You’re all caught up." : "Conversations will appear after you send interest in a home."}
          />
        )}
      </main>
      <BottomNav active="inbox" navigate={go} />
    </div>
  );
}

function ChatScreen({
  go,
  actorId,
  onError,
  interestId,
  initialMessages,
  listing,
  visit,
  onChanged,
}: {
  go: (screen: Screen) => void;
  actorId: string;
  onError: (message: string) => void;
  interestId: string;
  initialMessages: PilotMessage[];
  listing: ListingData;
  visit?: PilotVisit;
  onChanged: () => Promise<void>;
}) {
  const [draft, setDraft] = useState("");
  const [optimisticMessages, setOptimisticMessages] = useState<Array<[string, string]>>([]);
  const threadMessages = initialMessages.filter(
    (message) => message.interest_id === interestId,
  );
  const participantName =
    threadMessages.find((message) => message.sender_id !== actorId)?.sender_name ??
    "Household";
  const messages: Array<[string, string]> = [
    ...threadMessages.map(
      (message) =>
        [
          message.sender_id === actorId ? "mine" : "theirs",
          message.body,
        ] as [string, string],
    ),
    ...optimisticMessages,
  ];
  useEffect(() => {
    void apiAction({
      action: "conversation.read",
      actorId,
      interestId,
      readAt: Date.now(),
    });
  }, [actorId, interestId, initialMessages.length]);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) return;
    const body = draft.trim();
    try {
      await apiAction({
        action: "message.send",
        actorId,
        interestId,
        body,
      });
      setOptimisticMessages((current) => [...current, ["mine", body]]);
      setDraft("");
      await onChanged();
      setOptimisticMessages([]);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not send the message.");
    }
  }
  return (
    <div className="screen ivory-screen">
      <header className="chat-header">
        <button className="icon-button" onClick={() => go("inbox")}><ArrowLeft size={20} /></button>
        <span className="chat-household-icon"><Users size={20} weight="duotone" /></span>
        <div><strong>{participantName}</strong><small>{listing.title}</small></div>
        <button className="report-link" onClick={() => go("report")}><Flag size={15} /> Report</button>
      </header>
      <main className="chat-page">
        <div className="chat-day">Conversation</div>
        {messages.length === 0 && (
          <Notice
            icon={<ChatCircleDots size={18} />}
            title="Start the conversation"
            body="Your profile and interest have been shared. Ask the household anything about the room or home."
            tone="ivory"
          />
        )}
        {messages.map(([side, text], index) => (
          <div className={cx("message", side === "mine" && "message-mine")} key={`${text}-${index}`}>
            {side !== "mine" && <span className="message-household-icon"><Users size={15} /></span>}
            <p>{text}</p>
          </div>
        ))}
        <div className="visit-card">
          <CalendarBlank size={20} weight="duotone" />
          <div>
            <strong>Home visit</strong>
            <p>
              {visit
                ? new Date(visit.starts_at).toLocaleString("en-IN", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })
                : "No visit proposed yet"}
              <br />{listing.area}
            </p>
          </div>
        </div>
        {!visit && (
          <div className="visit-actions">
            <Button
              variant="secondary"
              onClick={async () => {
                try {
                  await apiAction({
                    action: "visit.propose",
                    actorId,
                    interestId,
                    startsAt: Date.now() + 5 * 24 * 60 * 60 * 1000,
                  });
                  await onChanged();
                } catch (error) {
                  onError(error instanceof Error ? error.message : "Could not propose a visit.");
                }
              }}
            >
              Propose a visit
            </Button>
          </div>
        )}
        {visit?.status === "proposed" && (
          <div className="visit-actions">
            <Button
              variant="secondary"
              onClick={async () => {
                try {
                  await apiAction({
                    action: "visit.propose",
                    actorId,
                    interestId,
                    startsAt: Date.now() + 5 * 24 * 60 * 60 * 1000,
                  });
                  await onChanged();
                } catch (error) {
                  onError(error instanceof Error ? error.message : "Could not suggest another time.");
                }
              }}
            >
              Suggest another time
            </Button>
            <Button
              variant="coral"
              onClick={async () => {
                try {
                  await apiAction({
                    action: "visit.respond",
                    actorId,
                    visitId: visit.id,
                    status: "accepted",
                  });
                  await onChanged();
                } catch (error) {
                  onError(error instanceof Error ? error.message : "Could not confirm the visit.");
                }
              }}
            >
              Accept visit
            </Button>
          </div>
        )}
        {visit && visit.status !== "proposed" && (
          <p className="visit-status-note">Visit {visit.status.replaceAll("_", " ")}.</p>
        )}
        <Notice
          icon={<ShieldCheck size={18} />}
          title="Meet in a shared space first"
          body="Keep communication in Nestly until you feel comfortable."
          tone="ivory"
        />
      </main>
      <form className="message-composer" onSubmit={send}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Write a message…" />
        <button type="submit" aria-label="Send message"><PaperPlaneTilt size={19} weight="fill" /></button>
      </form>
    </div>
  );
}

function PostScreen({
  go,
  post,
  setPost,
  photos,
  setPhotos,
  videoUrl,
  setVideoUrl,
  onError,
  continueToBasics,
}: {
  go: (screen: Screen) => void;
  post: string;
  setPost: (value: string) => void;
  photos: string[];
  setPhotos: (value: string[]) => void;
  videoUrl: string;
  setVideoUrl: (value: string) => void;
  onError: (message: string) => void;
  continueToBasics: () => void;
}) {
  const [videoOpen, setVideoOpen] = useState(false);

  async function uploadPhotos(files: FileList | null) {
    if (!files?.length) return;
    const form = new FormData();
    form.set("actorId", "demo-poster");
    Array.from(files).slice(0, 8).forEach((file) => form.append("files", file));
    try {
      const response = await fetch("/api/media", { method: "POST", body: form });
      const result = (await response.json()) as {
        uploaded?: Array<{ url: string }>;
        error?: string;
      };
      if (!response.ok) throw new Error(result.error ?? "Upload failed.");
      setPhotos([...photos, ...(result.uploaded ?? []).map((item) => item.url)].slice(0, 8));
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not upload the photos.");
    }
  }

  return (
    <div className="screen botanical-screen">
      <ScreenHeader onBack={() => go("welcome")} dark action={<Avatar />} />
      <main className="post-page">
        <span className="section-kicker">Create vacancy</span>
        <h1>Start with the post you already wrote</h1>
        <p>Nestly will organize it into room, home, household, costs and move-in details.</p>
        <textarea
          value={post}
          onChange={(e) => setPost(e.target.value)}
          placeholder="Paste or write the real vacancy details: rent, monthly costs, move-in date, room features and household preferences."
        />
        <div className="upload-row">
          {photos.slice(0, 2).map((photo) => (
            <Image src={photo} alt="Room upload preview" key={photo} width={130} height={75} unoptimized />
          ))}
          <label className="upload-button">
            <Camera size={22} /><span>Add photos</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(event) => void uploadPhotos(event.target.files)}
            />
          </label>
        </div>
        <button className="add-video" onClick={() => setVideoOpen((value) => !value)}><Plus size={17} /> Add a video link <CaretRight size={17} /></button>
        {videoOpen && (
          <label className="auth-input">
            <span>URL</span>
            <input
              value={videoUrl}
              onChange={(event) => setVideoUrl(event.target.value)}
              placeholder="https://youtu.be/…"
              type="url"
            />
          </label>
        )}
        <Notice
          icon={photos.length >= 2 ? <Lock size={18} /> : <Camera size={18} />}
          title={photos.length >= 2 ? "Photos ready" : "Add at least 2 real photos"}
          body={photos.length >= 2 ? "Exact addresses stay private; only the approximate locality appears publicly." : "Use current photos of the available room. Nestly will never substitute demo photos in your listing."}
          tone={photos.length >= 2 ? "moss" : "ivory"}
        />
        <Button disabled={photos.length < 2 || post.trim().length < 20} onClick={continueToBasics}>Continue</Button>
      </main>
    </div>
  );
}

function PostBasicsScreen({
  go,
  createDraft,
  basics,
  setBasics,
}: {
  go: (screen: Screen) => void;
  createDraft: () => Promise<void>;
  basics: ListingBasics;
  setBasics: (value: ListingBasics) => void;
}) {
  const [hasPhotoPermission, setHasPhotoPermission] = useState(false);
  const basicsComplete = Boolean(
    basics.locality.trim() &&
      basics.roomType.trim() &&
      basics.availableFrom.trim() &&
      basics.posterRelationship.trim(),
  );
  const rows = [
    [MapPin, "Approximate locality", "locality"],
    [Buildings, "Which space is becoming available?", "roomType"],
    [CalendarBlank, "Available from", "availableFrom"],
    [Users, "Who is posting?", "posterRelationship"],
  ] as const;
  return (
    <div className="screen ivory-screen">
      <ScreenHeader onBack={() => go("post")} title="A few basics first" action={<Avatar />} />
      <main className="form-page">
        <span className="progress-label">Step 2 of 3</span>
        <div className="form-row-list">
          {rows.map(([Icon, label, field]) => (
            <label className="form-row" key={label}>
              <span className="form-row-icon"><Icon size={21} weight="duotone" /></span>
              <span>
                <small>{label}</small>
                <input
                  value={basics[field]}
                  onChange={(event) => setBasics({ ...basics, [field]: event.target.value })}
                />
              </span>
            </label>
          ))}
        </div>
        <Notice icon={<Lock size={17} />} title="Approximate locality only" body="The exact address remains private until both people confirm a visit." tone="ivory" />
        <label className="check-row solid-check"><input type="checkbox" checked={hasPhotoPermission} onChange={(event) => setHasPhotoPermission(event.target.checked)} /><span>I have permission to publish these room photos.</span></label>
        <Button disabled={!basicsComplete || !hasPhotoPermission} icon={<Sparkle size={18} weight="fill" />} onClick={() => void createDraft()}>Create my draft</Button>
        <Button variant="ghost" onClick={() => go("post")}>Back</Button>
      </main>
    </div>
  );
}

function DraftScreen({
  go,
  publishDraft,
  listingDraft,
  setListingDraft,
  discardDraft,
  onSaved,
  recheckEvidence,
}: {
  go: (screen: Screen) => void;
  publishDraft: () => Promise<void>;
  listingDraft: ListingDraft | null;
  setListingDraft: (value: ListingDraft | null) => void;
  discardDraft: () => Promise<void>;
  onSaved: () => void;
  recheckEvidence: (
    photos: EvidencePhoto[],
    confirmedClaimKeys: string[],
  ) => Promise<void>;
}) {
  const [evidenceBusy, setEvidenceBusy] = useState(false);
  const details = ["Shared facilities", "Household", "Costs", "Move-in", "Rules"];
  const review = listingDraft?.draft.evidenceReview;
  const confirmedClaimKeys =
    review?.claims
      .filter((claim) => claim.state === "owner_confirmed")
      .map((claim) => claim.key) ?? [];
  const roomClaim = review?.claims.find((claim) => claim.key === "private_room");
  const hasMinimumRoomEvidence = Boolean(
    roomClaim && roomClaim.supportedCount >= roomClaim.requiredCount,
  );
  const hasCompleteClaimEvidence = Boolean(
    review?.claims.length &&
      review.claims.every(
        (claim) => claim.supportedCount >= claim.requiredCount,
      ),
  );
  const availableLabels = [
    "private_room",
    "balcony",
    "bathroom",
    "living_room",
    "kitchen",
    "bed",
    "wardrobe",
    "desk",
    "window",
    "other",
  ];
  const displayLabel = (label: string) =>
    label
      .replaceAll("_", " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase());

  async function applyEvidence(
    photos: EvidencePhoto[],
    nextConfirmed = confirmedClaimKeys,
  ) {
    setEvidenceBusy(true);
    await recheckEvidence(photos, nextConfirmed);
    setEvidenceBusy(false);
  }

  async function addOwnerLabel(photo: EvidencePhoto, label: string) {
    if (!review || !label || photo.ownerLabels.includes(label)) return;
    await applyEvidence(
      review.photos.map((item) =>
        item.id === photo.id
          ? {
              ...item,
              ownerLabels: [...item.ownerLabels, label],
              rejectedAiLabels: item.rejectedAiLabels.filter(
                (rejected) => rejected !== label,
              ),
            }
          : item,
      ),
    );
  }

  async function removeOwnerLabel(photo: EvidencePhoto, label: string) {
    if (!review) return;
    await applyEvidence(
      review.photos.map((item) =>
        item.id === photo.id
          ? {
              ...item,
              ownerLabels: item.ownerLabels.filter((value) => value !== label),
            }
          : item,
      ),
    );
  }

  async function toggleAiLabel(photo: EvidencePhoto, label: string) {
    if (!review) return;
    const rejected = photo.rejectedAiLabels.includes(label);
    await applyEvidence(
      review.photos.map((item) =>
        item.id === photo.id
          ? {
              ...item,
              rejectedAiLabels: rejected
                ? item.rejectedAiLabels.filter((value) => value !== label)
                : [...item.rejectedAiLabels, label],
            }
          : item,
      ),
    );
  }

  async function toggleClaimConfirmation(claimKey: string) {
    if (!review) return;
    const next = confirmedClaimKeys.includes(claimKey)
      ? confirmedClaimKeys.filter((key) => key !== claimKey)
      : [...confirmedClaimKeys, claimKey];
    await applyEvidence(review.photos, next);
  }

  return (
    <div className="screen ivory-screen">
      <ScreenHeader onBack={() => go("post-basics")} action={<Avatar />} />
      <main className="draft-page">
        <span className="section-kicker">AI draft</span>
        <h1>Check the draft</h1>
        <p>
          We separated what your post claims from what the photos actually
          support. You can correct every label.
        </p>
        {review && (
          <section className="evidence-overview">
            <div className="evidence-score-row">
              <div>
                <span className="micro-label">Evidence completeness</span>
                <strong>{review.completenessScore}%</strong>
              </div>
              <span className={cx("analysis-source", review.source)}>
                {review.source === "openai"
                  ? "AI vision checked"
                  : "Manual review needed"}
              </span>
            </div>
            <div className="evidence-meter">
              <span style={{ width: `${review.completenessScore}%` }} />
            </div>
            {review.missingWarnings.map((warning) => (
              <div className="evidence-warning" key={warning}>
                <Warning size={14} /> {warning}
              </div>
            ))}
            {review.contradictions.map((contradiction) => (
              <div className="evidence-warning contradiction" key={contradiction}>
                <Warning size={14} /> {contradiction}
              </div>
            ))}
          </section>
        )}
        <section className="draft-card evidence-claims">
          {(review?.claims ?? []).map((claim) => (
            <div className="draft-row evidence-claim-row" key={claim.key}>
              <span>
                {claim.label}
                <small>
                  {claim.supportedCount}/{claim.requiredCount} supporting photos
                </small>
              </span>
              <button
                className={cx("evidence-state", claim.state)}
                disabled={evidenceBusy}
                onClick={() => void toggleClaimConfirmation(claim.key)}
                title="Confirm or remove owner confirmation"
              >
                {claim.state === "ai_detected" && <Sparkle size={13} />}
                {claim.state === "owner_confirmed" && (
                  <CheckCircle size={13} weight="fill" />
                )}
                {claim.state === "not_photo_supported" && <Warning size={13} />}
                {claim.state.replaceAll("_", " ")}
              </button>
            </div>
          ))}
          <div className="uncertain-box">
            <strong>Is the balcony private to this room?</strong>
            <div>
              <Chip
                selected={listingDraft?.draft.privateBalcony ?? true}
                onClick={() =>
                  listingDraft &&
                  setListingDraft({
                    ...listingDraft,
                    draft: { ...listingDraft.draft, privateBalcony: true },
                  })
                }
              >
                Yes
              </Chip>
              <Chip
                selected={listingDraft ? !listingDraft.draft.privateBalcony : false}
                onClick={() =>
                  listingDraft &&
                  setListingDraft({
                    ...listingDraft,
                    draft: { ...listingDraft.draft, privateBalcony: false },
                  })
                }
              >
                No
              </Chip>
              <Chip onClick={() =>
                listingDraft &&
                setListingDraft({
                  ...listingDraft,
                  draft: { ...listingDraft.draft, privateBalcony: false },
                })
              }>Shared</Chip>
            </div>
          </div>
          {details.map((item) => (
            <div className="draft-row" key={item}><span>{item}</span><span className="confirmed"><CheckCircle size={14} weight="fill" /> From your post</span></div>
          ))}
        </section>
        <section className="photo-evidence-section">
          <div className="photo-evidence-heading">
            <div>
              <span className="section-kicker">Photo labels</span>
              <h2>Edit what each photo proves</h2>
            </div>
            {evidenceBusy && <SpinnerGap className="spin" size={18} />}
          </div>
          {(review?.photos ?? []).map((photo, index) => (
            <article className="evidence-photo-card" key={photo.id}>
              <Image
                src={photo.url}
                alt={`Listing evidence ${index + 1}`}
                width={120}
                height={92}
                unoptimized
              />
              <div>
                <strong>Photo {index + 1}</strong>
                {photo.duplicateOf && (
                  <small className="duplicate-note">
                    Duplicate of {photo.duplicateOf}
                  </small>
                )}
                <span className="photo-label-caption">AI detected — tap to reject</span>
                <div className="evidence-labels">
                  {photo.aiLabels.length ? (
                    photo.aiLabels.map((label) => (
                      <button
                        key={label}
                        disabled={evidenceBusy}
                        className={cx(
                          "evidence-label",
                          photo.rejectedAiLabels.includes(label) && "rejected",
                        )}
                        onClick={() => void toggleAiLabel(photo, label)}
                      >
                        {displayLabel(label)}
                      </button>
                    ))
                  ) : (
                    <small>No confident AI label</small>
                  )}
                </div>
                <span className="photo-label-caption">Owner corrections</span>
                <div className="evidence-labels owner-labels">
                  {photo.ownerLabels.map((label) => (
                    <button
                      key={label}
                      disabled={evidenceBusy}
                      className="evidence-label"
                      onClick={() => void removeOwnerLabel(photo, label)}
                      title="Remove owner label"
                    >
                      {displayLabel(label)} <X size={10} />
                    </button>
                  ))}
                  <select
                    value=""
                    disabled={evidenceBusy}
                    aria-label={`Add owner label to photo ${index + 1}`}
                    onChange={(event) =>
                      void addOwnerLabel(photo, event.target.value)
                    }
                  >
                    <option value="">+ Add label</option>
                    {availableLabels
                      .filter((label) => !photo.ownerLabels.includes(label))
                      .map((label) => (
                        <option value={label} key={label}>
                          {displayLabel(label)}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            </article>
          ))}
          <Button
            variant="secondary"
            disabled={evidenceBusy || !review}
            icon={<Sparkle size={17} />}
            onClick={() =>
              review && void applyEvidence(review.photos, confirmedClaimKeys)
            }
          >
            Recheck all evidence
          </Button>
        </section>
        <Notice
          icon={<ShieldCheck size={18} />}
          title="Your exact address is never public"
          body="Visitors see the approximate locality until you accept a visit."
          tone="ivory"
        />
        {!hasMinimumRoomEvidence && (
          <Notice
            icon={<Warning size={18} />}
            title="Two room photos are required"
            body="Add or correct labels on at least two distinct photos that clearly show the private room."
            tone="coral"
          />
        )}
        {hasMinimumRoomEvidence && !hasCompleteClaimEvidence && (
          <Notice
            icon={<Warning size={18} />}
            title="Support every advertised feature"
            body="Add or correct photo labels for each active claim before publishing, or remove the unsupported claim from the listing."
            tone="coral"
          />
        )}
        <Button
          disabled={!hasCompleteClaimEvidence || evidenceBusy}
          onClick={() => void publishDraft()}
        >
          Confirm and publish
        </Button>
        <button className="text-link dark-link" onClick={onSaved}>Save draft</button>
        <button className="withdraw-link" onClick={() => void discardDraft()}>Discard draft</button>
      </main>
    </div>
  );
}

function LiveScreen({ go, listing }: { go: (screen: Screen) => void; listing: ListingData }) {
  const [copied, setCopied] = useState(false);
  const sharePath = `/?listing=${encodeURIComponent(listing.id)}`;
  const shareUrl =
    typeof window === "undefined"
      ? sharePath
      : `${window.location.origin}${sharePath}`;
  async function copyLink() {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
  }
  async function shareListing() {
    try {
      if (navigator.share) {
        await navigator.share({
          title: listing.title,
          text: `${listing.room} in ${listing.locality} · ${monthlyPriceSummary(listing)}.`,
          url: shareUrl,
        });
      } else {
        await copyLink();
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      await copyLink();
    }
  }
  function downloadPreview() {
    const imageUrl = listingImage(listing);
    if (!imageUrl) return;
    const link = document.createElement("a");
    link.href = imageUrl;
    link.download = `nestly-${listing.locality.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-room.png`;
    link.click();
  }
  return (
    <div className="screen botanical-screen">
      <ScreenHeader dark action={<Avatar />} />
      <main className="live-page">
        <CheckCircle size={44} weight="fill" />
        <h1>Your vacancy is live</h1>
        <p>Your listing is ready to share.</p>
        <article className="live-listing">
          <ListingVisual listing={listing} width={115} height={100} />
          <div><span className="micro-label">{listing.area}</span><strong>{listing.title}</strong><small>{monthlyPriceSummary(listing)}</small></div>
        </article>
        <label className="share-link"><span>{shareUrl}</span><button onClick={() => void copyLink()}><Copy size={15} /> {copied ? "Copied" : "Copy"}</button></label>
        <span className="field-label light-label">Share where people already look</span>
        <div className="share-actions">
          <button onClick={() => void copyLink()}><Copy size={18} /> Copy link</button>
          <button onClick={() => void shareListing()}><PaperPlaneTilt size={18} /> Share</button>
          <button disabled={!listingImage(listing)} onClick={downloadPreview}><ImageSquare size={18} /> Download preview</button>
        </div>
        <article className="share-preview">
          <ListingVisual listing={listing} width={86} height={80} alt="" />
          <div><strong>{listing.title}</strong><small>{listing.room} · {listing.bath}</small><span>View on Nestly</span></div>
        </article>
        <Button onClick={() => go("dashboard")}>View poster dashboard</Button>
      </main>
    </div>
  );
}

function PosterEmptyScreen({
  go,
  navigate,
}: {
  go: (screen: Screen) => void;
  navigate: (screen: Screen) => void;
}) {
  return (
    <div className="screen botanical-screen">
      <ScreenHeader dark action={<Avatar />} />
      <main className="dashboard-page content-with-nav">
        <span className="section-kicker">Your listings</span>
        <h1>No vacancy published yet</h1>
        <div className="dark-empty">
          <House size={38} weight="duotone" />
          <h2>Create your first vacancy</h2>
          <p>Add the real room details and at least two current photos. Your dashboard will appear after publishing.</p>
          <Button onClick={() => go("post")}>Create vacancy</Button>
        </div>
      </main>
      <BottomNav active="profile" navigate={navigate} />
    </div>
  );
}

function MissingListingScreen({ go }: { go: (screen: Screen) => void }) {
  return (
    <div className="screen ivory-screen">
      <ScreenHeader onBack={() => go("results")} action={<Avatar />} />
      <main className="empty-page content-with-nav">
        <span className="section-kicker">Listing unavailable</span>
        <h1>This room is no longer available</h1>
        <p>It may have been filled, paused or withdrawn by the household.</p>
        <Button onClick={() => go("results")}>Back to live rooms</Button>
      </main>
      <BottomNav active="search" navigate={go} />
    </div>
  );
}

function DashboardScreen({
  go,
  navigate,
  onError,
  listing,
  metrics,
  interests,
  openInterest,
  onEdit,
  onChanged,
  extras,
}: {
  go: (screen: Screen) => void;
  navigate: (screen: Screen) => void;
  onError: (message: string) => void;
  listing: ListingData;
  metrics: BootstrapData["dashboard"];
  interests: PilotInterest[];
  openInterest: (interestId: string) => void;
  onEdit: () => void;
  onChanged: () => Promise<void>;
  extras: MoveInExtra[];
}) {
  const [paused, setPaused] = useState(listing.status === "paused");
  const [extraTitle, setExtraTitle] = useState("");
  const [extraPrice, setExtraPrice] = useState("");
  const [extraCondition, setExtraCondition] = useState<MoveInExtra["condition"]>("good");
  async function setListingStatus(status: "live" | "paused" | "filled" | "withdrawn") {
    try {
      await apiAction({
        action: "listing.status",
        actorId: "demo-poster",
        listingId: listing.id,
        status,
      });
      setPaused(status === "paused");
      await onChanged();
      if (status === "filled") go("welcome");
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not update the listing.");
    }
  }
  async function addExtra() {
    try {
      const rupees = Number(extraPrice.replace(/[^\d]/g, ""));
      await apiAction({
        action: "extra.create",
        actorId: "demo-poster",
        listingId: listing.id,
        title: extraTitle,
        description: "Available for the incoming resident",
        condition: extraCondition,
        pricePaise: rupees * 100,
      });
      setExtraTitle("");
      setExtraPrice("");
      await onChanged();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not add this item.");
    }
  }
  async function updateExtraStatus(
    extraId: string,
    status: "available" | "sold" | "withdrawn",
  ) {
    try {
      await apiAction({ action: "extra.status", actorId: "demo-poster", extraId, status });
      await onChanged();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not update this item.");
    }
  }
  return (
    <div className="screen ivory-screen">
      <ScreenHeader action={<Avatar />} />
      <main className="dashboard-page content-with-nav">
        <span className="section-kicker">Your listing</span>
        <h1>Your vacancy</h1>
        <article className="dashboard-hero">
          <ListingVisual listing={listing} width={353} height={170} />
          <div><strong>{listing.title}</strong><small>{paused ? "Paused" : listing.status} · {listing.confirmed}</small></div>
        </article>
        <div className="metrics-row">
          <div><strong>{metrics.views}</strong><small>Views</small></div>
          <div><strong>{metrics.interests}</strong><small>Interests</small></div>
          <div><strong>{metrics.visits}</strong><small>Visits proposed</small></div>
        </div>
        <Notice icon={<Clock size={18} />} title="Keep availability current" body="Listings stay visible when you reconfirm each week." />
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await apiAction({
                action: "listing.reconfirm",
                actorId: "demo-poster",
                listingId: listing.id,
              });
              await onChanged();
            } catch (error) {
              onError(error instanceof Error ? error.message : "Could not reconfirm the listing.");
            }
          }}
        >
          Reconfirm availability
        </Button>
        <section className="extras-manager">
          <div className="section-title-row"><h2>Move-in extras</h2><span>{extras.length} items</span></div>
          <p>Offer furniture or appliances directly to the person moving in.</p>
          <div className="extras-form">
            <input value={extraTitle} onChange={(event) => setExtraTitle(event.target.value)} placeholder="Item, for example study desk" />
            <input value={extraPrice} onChange={(event) => setExtraPrice(event.target.value)} inputMode="numeric" placeholder="Price in ₹" />
            <select value={extraCondition} onChange={(event) => setExtraCondition(event.target.value as MoveInExtra["condition"])}>
              <option value="new">New</option>
              <option value="like_new">Like new</option>
              <option value="good">Good</option>
              <option value="fair">Fair</option>
            </select>
            <Button disabled={extraTitle.trim().length < 3 || Number(extraPrice.replace(/[^\d]/g, "")) < 100} onClick={() => void addExtra()}>
              <Plus size={16} /> Add item
            </Button>
          </div>
          <div className="extras-list">
            {extras.length === 0 && <small>No extras added yet.</small>}
            {extras.map((extra) => (
              <article key={extra.id}>
                <div><strong>{extra.title}</strong><small>{money(extra.price_paise / 100)} · {extra.status}</small></div>
                {extra.status === "reserved" ? (
                  <button onClick={() => void updateExtraStatus(extra.id, "sold")}>Mark sold</button>
                ) : extra.status === "sold" ? (
                  <button onClick={() => void updateExtraStatus(extra.id, "available")}>Relist</button>
                ) : (
                  <button onClick={() => void updateExtraStatus(extra.id, "withdrawn")}>Remove</button>
                )}
              </article>
            ))}
          </div>
        </section>
        <div className="section-title-row"><h2>Interested people</h2><span>{interests.length} total</span></div>
        {interests.length ? (
          <div className="interest-list">
          {interests.map((interest) => (
            <button className="interest-row" key={interest.id} onClick={() => openInterest(interest.id)}>
              <span className="interest-person-icon"><User size={19} weight="duotone" /></span>
              <div><strong>{interest.seeker_name ?? "Interested seeker"}</strong><small>{interest.workplace ?? "Profile details available"}</small></div>
              <span>{interest.status.replaceAll("_", " ")}</span>
              <CaretRight size={16} />
            </button>
          ))}
          </div>
        ) : (
          <Notice icon={<Users size={18} />} title="No interest received yet" body="New seeker profiles will appear here after they send interest." tone="ivory" />
        )}
        <div className="dashboard-actions">
          <Button variant="secondary" onClick={onEdit}><PencilSimple size={17} /> Edit listing</Button>
          <Button variant="secondary" onClick={() => void setListingStatus(paused ? "live" : "paused")}>{paused ? "Resume listing" : "Pause listing"}</Button>
          <Button variant="coral" onClick={() => void setListingStatus("filled")}>Mark as filled</Button>
        </div>
        <button className="withdraw-link" onClick={() => void setListingStatus("withdrawn")}>Withdraw listing</button>
      </main>
      <BottomNav active="profile" navigate={navigate} />
    </div>
  );
}

function InterestDetailScreen({
  go,
  onError,
  interest,
  onChanged,
}: {
  go: (screen: Screen) => void;
  onError: (message: string) => void;
  interest: PilotInterest;
  onChanged: () => Promise<void>;
}) {
  async function updateStatus(status: "shortlisted" | "rejected" | "accepted") {
    try {
      await apiAction({
        action: "interest.status",
        actorId: "demo-poster",
        interestId: interest.id,
        status,
      });
      await onChanged();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not update this interest.");
    }
  }
  return (
    <div className="screen ivory-screen">
      <ScreenHeader onBack={() => go("dashboard")} title={`${interest.seeker_name ?? "Seeker"}’s interest`} action={<DotsThree size={22} />} />
      <main className="interest-detail-page">
        <section className="profile-summary">
          <Avatar size="large" />
          <div><h1>{interest.seeker_name ?? "Ananya Rao"}</h1><p>{interest.workplace}</p><span><Sparkle size={13} /> Profile reviewed</span></div>
        </section>
        <div className="profile-facts">
          <div><MapPin size={18} /><span>Location</span><strong>Bellandur, Bengaluru</strong></div>
          <div><Wallet size={18} /><span>Budget</span><strong>{money(interest.budget_paise / 100)}</strong></div>
          <div><CalendarBlank size={18} /><span>Move-in date</span><strong>{interest.move_in}</strong></div>
          <div><Buildings size={18} /><span>Work location</span><strong>{interest.workplace}</strong></div>
        </div>
        <Notice icon={<Warning size={18} />} title="Preference difference" body="Ananya prefers quiet evenings. Your home is social on some weekends." tone="coral" />
        <section className="about-card"><h2>Intro note</h2><p>“{interest.message}”</p></section>
        <div className="chip-grid">
          <Chip selected={interest.status === "shortlisted"} onClick={() => void updateStatus("shortlisted")}>Shortlist</Chip>
          <Chip selected={interest.status === "accepted"} onClick={() => void updateStatus("accepted")}>Accept</Chip>
          <Chip selected={interest.status === "rejected"} onClick={() => void updateStatus("rejected")}>Decline</Chip>
        </div>
        <div className="verification-row"><CheckCircle size={19} weight="fill" /><span>Phone verified</span><CheckCircle size={19} weight="fill" /><span>Workplace confirmed</span></div>
        <div className="sticky-action-bar">
          <Button variant="secondary" onClick={() => go("chat")}>Message</Button>
          <Button
            onClick={async () => {
              try {
                await apiAction({
                  action: "visit.propose",
                  actorId: "demo-poster",
                  interestId: interest.id,
                  startsAt: Date.now() + 3 * 24 * 60 * 60 * 1000,
                });
                await onChanged();
                go("chat");
              } catch (error) {
                onError(error instanceof Error ? error.message : "Could not propose the visit.");
              }
            }}
          >
            Propose a visit
          </Button>
        </div>
      </main>
    </div>
  );
}

function SavedScreen({
  go,
  listings,
  savedIds,
  openListing,
}: {
  go: (screen: Screen) => void;
  listings: ListingData[];
  savedIds: string[];
  openListing: (listingId: string) => void;
}) {
  const savedListings = listings.filter((listing) => savedIds.includes(listing.id));
  return (
    <div className="screen botanical-screen">
      <ScreenHeader dark action={<Avatar />} />
      <main className="saved-page content-with-nav">
        <span className="section-kicker">Your shortlist</span>
        <h1>Saved for later</h1>
        {savedListings.length ? (
          <div className="saved-list">
            {savedListings.map((match, index) => (
              <button className="saved-card" key={match.id} onClick={() => openListing(match.id)}>
                <ListingVisual listing={match} index={index} width={353} height={130} />
                <Heart size={18} weight="fill" />
                <div><strong>{match.title}</strong><span>{monthlyPriceSummary(match)}</span>{match.fit > 0 && <small>{match.fit}% fit</small>}</div>
              </button>
            ))}
          </div>
        ) : (
          <div className="dark-empty"><Heart size={36} /><h2>No saved rooms yet</h2><p>Tap the heart on a room to keep it here.</p><Button onClick={() => go("results")}>Explore rooms</Button></div>
        )}
        <Button variant="dark" onClick={() => go("results")}>Compare {savedListings.length || 0} homes</Button>
      </main>
      <BottomNav active="saved" navigate={go} />
    </div>
  );
}

function ProfileScreen({
  go,
  profile,
  settings,
  notifications,
  unreadCount,
  onError,
  onChanged,
}: {
  go: (screen: Screen) => void;
  profile?: PilotProfile;
  settings: PilotSettings;
  notifications: PilotNotification[];
  unreadCount: number;
  onError: (message: string) => void;
  onChanged: () => Promise<void>;
}) {
  const [panel, setPanel] = useState<"preferences" | "privacy" | "alerts" | "legal" | null>(null);
  const [preferences, setPreferences] = useState(settings.preferences);
  const [alerts, setAlerts] = useState(settings.alerts);
  const [privacy, setPrivacy] = useState(settings.privacy);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deviceAlertState, setDeviceAlertState] = useState<
    NotificationPermission | "unsupported" | "registering" | "unconfigured" | "failed"
  >(
    typeof Notification === "undefined" ? "unsupported" : Notification.permission,
  );

  async function enableDeviceAlerts() {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      setDeviceAlertState("unsupported");
      return;
    }
    const permission = await Notification.requestPermission();
    setDeviceAlertState(permission);
    if (permission === "granted") {
      try {
        setDeviceAlertState("registering");
        const registration = await navigator.serviceWorker.ready;
        const push = await registerWebPushToken(registration);
        if (push.state !== "registered") {
          setDeviceAlertState(push.state);
          return;
        }
        await apiAction({
          action: "device.register",
          actorId: "demo-seeker",
          token: push.token,
        });
        setDeviceAlertState("granted");
        await registration.showNotification("Nestly alerts enabled", {
          body: "New messages, visits and listing reminders can now appear on this device.",
          icon: "/icon-192.png",
          tag: "nestloop-alerts-enabled",
        });
      } catch {
        setDeviceAlertState("failed");
      }
    }
  }

  async function saveSettings(acceptTerms = false) {
    try {
      await apiAction({
        action: "profile.settings",
        actorId: "demo-seeker",
        preferences,
        alerts,
        privacy,
        acceptTerms,
      });
      await onChanged();
      setPanel(null);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not save settings.");
    }
  }

  return (
    <div className="screen botanical-screen">
      <ScreenHeader dark action={<Avatar />} />
      <main className="profile-page content-with-nav">
        <span className="section-kicker">Account</span>
        <h1>Profile & settings</h1>
        <section className="profile-hero">
          <Avatar size="large" />
          <div>
            <strong>{profile?.display_name ?? "Your profile"}</strong>
            <small>{hasCompleteProfile(profile) ? "Ready to share with households" : "Add the missing details before sending interest"}</small>
            <span>{profile?.workplace ? `Works or studies near ${profile.workplace}` : "Workplace or college not added"}</span>
          </div>
        </section>
        <div className="compact-stats">
          <div><Buildings size={17} /><small>Move-in</small><strong>{profile?.move_in ?? "Not added"}</strong></div>
          <div><Users size={17} /><small>Preference</small><strong>{preferences[0] ?? "Not added"}</strong></div>
          <div><Wallet size={17} /><small>Budget</small><strong>{profile?.budget_paise ? money(profile.budget_paise / 100) : "Not added"}</strong></div>
        </div>
        <span className="settings-group-label">Profile</span>
        <div className="profile-rows">
          <button onClick={() => go("profile-setup")}><User size={19} /><span><strong>Personal details</strong><small>{profile?.bio ?? "Introduce yourself to households"}</small></span><CaretRight size={17} /></button>
          <button onClick={() => setPanel("preferences")}><Buildings size={19} /><span><strong>Home preferences</strong><small>{preferences.length ? preferences.join(" · ") : "Set your household preferences"}</small></span><CaretRight size={17} /></button>
        </div>
        <span className="settings-group-label">Settings</span>
        <div className="profile-rows">
          <button onClick={() => setPanel("alerts")}><Bell size={19} /><span><strong>Notifications</strong><small>{unreadCount ? `${unreadCount} unread` : "Messages, visits and listing updates"}</small></span><CaretRight size={17} /></button>
          <button onClick={() => setPanel("privacy")}><ShieldCheck size={19} /><span><strong>Privacy</strong><small>Profile visibility and workplace precision</small></span><CaretRight size={17} /></button>
          <button onClick={() => setPanel("legal")}><ListChecks size={19} /><span><strong>Safety, terms & account</strong><small>Safety information and account removal</small></span><CaretRight size={17} /></button>
        </div>
        {!hasCompleteProfile(profile) && <Button variant="dark" onClick={() => go("profile-setup")}>Complete profile</Button>}
      </main>
      <BottomNav active="profile" navigate={go} />
      {panel && (
        <div className="sheet-scrim" onClick={() => setPanel(null)}>
          <section className="bottom-sheet settings-sheet" role="dialog" aria-modal="true" aria-label={`${panel} settings`} onClick={(event) => event.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="sheet-title-row">
              <h2>{panel === "legal" ? "Safety, terms & account" : panel === "alerts" ? "Notifications" : `${panel[0].toUpperCase()}${panel.slice(1)}`}</h2>
              <button className="icon-button" onClick={() => setPanel(null)} aria-label="Close settings"><X size={18} /></button>
            </div>
            {panel === "preferences" && (
              <div className="chip-grid">
                {["Quiet evenings", "Social weekends", "Non-smoking", "Shared cleaning", "Early mornings"].map((item) => (
                  <Chip
                    key={item}
                    selected={preferences.includes(item)}
                    onClick={() => setPreferences((current) => current.includes(item) ? current.filter((value) => value !== item) : [...current, item])}
                  >
                    {item}
                  </Chip>
                ))}
              </div>
            )}
            {panel === "alerts" && (
              <>
                <button className="device-alert-button" onClick={() => void enableDeviceAlerts()}>
                  <Bell size={17} weight="duotone" />
                  <span>
                    <strong>Device notifications</strong>
                    <small>
                      {deviceAlertState === "granted"
                        ? "Enabled on this device"
                        : deviceAlertState === "registering"
                          ? "Connecting this device…"
                        : deviceAlertState === "denied"
                          ? "Blocked in browser settings"
                          : deviceAlertState === "unconfigured"
                            ? "Firebase push configuration is missing"
                            : deviceAlertState === "failed"
                              ? "Could not register this device"
                          : deviceAlertState === "unsupported"
                            ? "Not supported by this browser"
                            : "Tap to enable"}
                    </small>
                  </span>
                </button>
                {Object.entries(alerts).map(([key, value]) => (
                  <label className="toggle-row" key={key}>
                    <span>{key === "listingFreshness" ? "Listing freshness" : `${key[0].toUpperCase()}${key.slice(1)}`}</span>
                    <input type="checkbox" checked={value} onChange={() => setAlerts({ ...alerts, [key]: !value })} />
                  </label>
                ))}
                <div className="notification-heading">
                  <span className="micro-label">Recent activity</span>
                  {unreadCount > 0 && (
                    <button
                      className="text-link dark-link"
                      onClick={async () => {
                        await apiAction({ action: "notification.read-all", actorId: "demo-seeker" });
                        await onChanged();
                      }}
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="notification-list">
                  {notifications.slice(0, 4).map((notification) => (
                    <article className={cx("notification-item", !notification.read_at && "unread")} key={notification.id}>
                      <Bell size={17} weight={notification.read_at ? "regular" : "fill"} />
                      <div><strong>{notification.title}</strong><small>{notification.body}</small></div>
                    </article>
                  ))}
                  {notifications.length === 0 && <p className="notification-empty">No recent activity.</p>}
                </div>
              </>
            )}
            {panel === "privacy" && (
              <>
                <label className="toggle-row"><span>Allow profile discovery after interest</span><input type="checkbox" checked={privacy.profileDiscoverable} onChange={() => setPrivacy({ ...privacy, profileDiscoverable: !privacy.profileDiscoverable })} /></label>
                <label className="toggle-row"><span>Show precise workplace</span><input type="checkbox" checked={privacy.preciseWorkplace} onChange={() => setPrivacy({ ...privacy, preciseWorkplace: !privacy.preciseWorkplace })} /></label>
                <Notice icon={<Lock size={18} />} title="Exact home addresses stay private" body="Addresses are revealed only after both people confirm a visit." />
              </>
            )}
            {panel === "legal" && (
              <>
                <section className="about-card">
                  <h2>Pilot terms</h2>
                  <p>Nestly is for adults arranging rooms in occupied homes. Payments, deposits, and identity checks happen outside the pilot.</p>
                </section>
                <section className="about-card">
                  <h2>Privacy</h2>
                  <p>Contact details and precise addresses remain private. Reports are visible only to the operations team.</p>
                </section>
                <label className="field-label">Type DELETE to remove your pilot account</label>
                <input className="settings-input" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} />
                <Button
                  variant="coral"
                  disabled={deleteConfirmation !== "DELETE"}
                  onClick={async () => {
                    try {
                      await apiAction({
                        action: "account.delete",
                        actorId: "demo-seeker",
                        confirmation: deleteConfirmation,
                      });
                      go("welcome");
                    } catch (error) {
                      onError(error instanceof Error ? error.message : "Could not delete the account.");
                    }
                  }}
                >
                  Delete account
                </Button>
              </>
            )}
            {panel !== "legal" && <Button onClick={() => void saveSettings()}>Save settings</Button>}
            {panel === "legal" && <Button variant="secondary" onClick={() => void saveSettings(true)}>Accept pilot terms</Button>}
          </section>
        </div>
      )}
    </div>
  );
}

function ReportScreen({
  go,
  onError,
  subjectMessageId,
  actorId,
  blockedUserId,
}: {
  go: (screen: Screen) => void;
  onError: (message: string) => void;
  subjectMessageId: string;
  actorId: string;
  blockedUserId: string;
}) {
  const [reason, setReason] = useState("Asked for money before a visit");
  const [details, setDetails] = useState("");
  const reasons = [
    "Asked for money before a visit",
    "The listing is no longer available",
    "The person is using fake details",
    "I’m being pressured or harassed",
    "Something else",
  ];
  return (
    <div className="screen ivory-screen">
      <ScreenHeader onBack={() => go("chat")} title="Report to Nestly" action={false} />
      <main className="report-page">
        <Notice icon={<ShieldCheck size={18} />} title="Private report" body="Nestly will attach this report to the current conversation for review." tone="ivory" />
        <h1>Report or block</h1>
        <p>Tell us what happened. The other person will not see your report.</p>
        <div className="reason-list">
          {reasons.map((item) => <label key={item}><input type="radio" checked={reason === item} onChange={() => setReason(item)} /><span>{item}</span></label>)}
        </div>
        <textarea className="form-textarea" value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Add anything that may help us review this…" />
        <Button
          variant="coral"
          onClick={async () => {
            try {
              await apiAction({
                action: "report.create",
                actorId,
                subjectType: "message",
                subjectId: subjectMessageId,
                category: reason.toLowerCase().replaceAll(" ", "_"),
                description: details,
              });
              go("chat");
            } catch (error) {
              onError(error instanceof Error ? error.message : "Could not submit the report.");
            }
          }}
        >
          Report conversation
        </Button>
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await apiAction({
                action: "user.block",
                actorId,
                blockedUserId,
              });
              go("inbox");
            } catch (error) {
              onError(error instanceof Error ? error.message : "Could not block the user.");
            }
          }}
        >
          Block user
        </Button>
      </main>
    </div>
  );
}

function AdminScreen({
  go,
  onError,
  report,
  onChanged,
}: {
  go: (screen: Screen) => void;
  onError: (message: string) => void;
  report?: PilotReport;
  onChanged: () => Promise<void>;
}) {
  const [resolved, setResolved] = useState(report?.status === "actioned" || report?.status === "closed");
  const [action, setAction] = useState<"none" | "hide_listing" | "suspend" | "dismiss">("none");
  const [resolution, setResolution] = useState("");
  if (!report) {
    return (
      <div className="screen admin-screen">
        <ScreenHeader onBack={() => go("welcome")} title="Nestly operations" />
        <main className="admin-page">
          <span className="section-kicker">Moderation queue</span>
          <h1>No open reports</h1>
          <Notice
            icon={<ShieldCheck size={19} />}
            title="The moderation queue is clear"
            body="Real user reports will appear here with their listing or conversation context."
            tone="moss"
          />
        </main>
      </div>
    );
  }
  return (
    <div className="screen admin-screen">
      <ScreenHeader onBack={() => go("welcome")} title="Nestly operations" action={<span className="case-status">{resolved ? "Resolved" : "Open"}</span>} />
      <main className="admin-page">
        <span className="section-kicker">Moderation queue</span>
        <h1>Case #{report.id.slice(0, 8).toUpperCase()}</h1>
        <article className="reported-card">
          <Warning size={28} aria-hidden="true" />
          <div><small>Reported item</small><strong>{report.subject_type.replaceAll("_", " ")}</strong><span>Reference {report.subject_id.slice(0, 8)}</span></div>
        </article>
        <Notice icon={<Warning size={19} />} title={report.category.replaceAll("_", " ")} body={report.description ?? "No additional description was supplied."} tone="coral" />
        <section className="audit-card">
          <h2>Account context</h2>
          <div><span>Poster reports</span><strong>0 previous</strong></div>
          <div><span>Listing confirmations</span><strong>3 on time</strong></div>
          <div><span>Account age</span><strong>11 months</strong></div>
        </section>
        <section className="audit-card">
          <h2>Audit history</h2>
          <div><span>Case opened by system</span><strong>28 min ago</strong></div>
          <div><span>Triage started by Ananya</span><strong>Now</strong></div>
        </section>
        <label className="field-label">Choose an action and reason</label>
        <div className="admin-actions">
          <Chip selected={action === "none"} onClick={() => setAction("none")}>No action</Chip>
          <Chip selected={action === "hide_listing"} onClick={() => setAction("hide_listing")}>Hide listing</Chip>
          <Chip selected={action === "suspend"} onClick={() => setAction("suspend")}>Suspend account</Chip>
          <Chip selected={action === "dismiss"} onClick={() => setAction("dismiss")}>Dismiss report</Chip>
        </div>
        <textarea className="form-textarea" value={resolution} onChange={(event) => setResolution(event.target.value)} />
        <Button
          variant="coral"
          onClick={async () => {
            try {
              await apiAction({
                action: "report.resolve",
                actorId: "demo-admin",
                reportId: report.id,
                status: action === "dismiss" ? "dismissed" : "actioned",
                accountAction: action,
                resolution,
              });
              setResolved(true);
              await onChanged();
            } catch (error) {
              onError(error instanceof Error ? error.message : "Could not record the moderation action.");
            }
          }}
        >
          {resolved ? "Resolution recorded" : "Record action"}
        </Button>
      </main>
    </div>
  );
}

export function NestlyApp() {
  const [screen, setScreen] = useState<Screen>("welcome");
  const [journey, setJourney] = useState<Journey>("seeker");
  const [prompt, setPrompt] = useState(searchPrompt);
  const [searchInterpretation, setSearchInterpretation] =
    useState<SearchInterpretation | null>(null);
  const [selectedCommute, setSelectedCommute] = useState<
    CommuteResult | undefined
  >();
  const [selectedFit, setSelectedFit] = useState<number | undefined>();
  const [saved, setSaved] = useState(false);
  const [toast, setToast] = useState("");
  const [data, setData] = useState<BootstrapData | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [selectedListingId, setSelectedListingId] = useState("");
  const [authDestination, setAuthDestination] = useState<Screen>("results");
  const [selectedInterestId, setSelectedInterestId] = useState("");
  const [uploadedPhotos, setUploadedPhotos] = useState<string[]>([]);
  const [listingVideoUrl, setListingVideoUrl] = useState("");
  const [listingBasics, setListingBasics] = useState<ListingBasics>({
    locality: "",
    roomType: "A private room",
    availableFrom: "",
    posterRelationship: "Current household member",
  });
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [vacancyPost, setVacancyPost] = useState("");
  const [listingDraft, setListingDraft] = useState<ListingDraft | null>(null);
  const notificationBaseline = useRef<{ actorId: string; ids: Set<string> } | null>(null);
  const activityCursor = useRef<Record<string, number>>({});
  const listingDeepLinkHandled = useRef(false);
  const actorId =
    journey === "poster"
      ? "demo-poster"
      : journey === "operations"
        ? "demo-admin"
        : "demo-seeker";

  const go = useMemo(
    () => (next: Screen) => {
      setScreen(next);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [],
  );

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2200);
  }

  function startJourney(nextJourney: Journey, initialScreen?: Screen) {
    setJourney(nextJourney);
    if (nextJourney !== "operations") {
      window.localStorage.setItem(LAST_JOURNEY_KEY, nextJourney);
    }
    if (initialScreen === "auth") setAuthDestination("results");
    go(initialScreen ?? (nextJourney === "seeker" ? "search" : nextJourney === "poster" ? "post" : "admin"));
  }

  function resumeJourney() {
    const lastJourney = window.localStorage.getItem(LAST_JOURNEY_KEY) === "poster"
      ? "poster"
      : "seeker";
    setJourney(lastJourney);
    setAuthDestination(lastJourney === "poster" ? "dashboard" : "results");
    go("auth");
  }

  function beginInterest() {
    if (hasCompleteProfile(data?.profile)) {
      go("interest");
      return;
    }
    setAuthDestination("profile-setup");
    go("auth");
  }

  function navigateFromPoster(next: Screen) {
    if (next === "results" || next === "saved") {
      setJourney("seeker");
      window.localStorage.setItem(LAST_JOURNEY_KEY, "seeker");
    }
    go(next);
  }

  async function refreshData(targetActorId = actorId, quiet = false) {
    if (!quiet) setDataLoading(true);
    try {
      const result = await apiBootstrap(targetActorId);
      setData(result);
      if (result.saved.length) setSaved(result.saved.includes(selectedListingId));
    } catch (error) {
      if (!quiet) {
        notify(error instanceof Error ? error.message : "Could not refresh Nestly.");
      }
    } finally {
      if (!quiet) setDataLoading(false);
    }
  }

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js");
  }, []);

  useEffect(() => {
    const unread = (data?.notifications ?? []).filter((item) => !item.read_at);
    if (!notificationBaseline.current || notificationBaseline.current.actorId !== actorId) {
      notificationBaseline.current = {
        actorId,
        ids: new Set(unread.map((item) => item.id)),
      };
      return;
    }
    const priorIds = notificationBaseline.current.ids;
    const fresh = unread.filter((item) => !priorIds.has(item.id));
    notificationBaseline.current.ids = new Set(unread.map((item) => item.id));
    if (
      !fresh.length ||
      !("Notification" in window) ||
      Notification.permission !== "granted"
    ) return;
    void navigator.serviceWorker.ready.then((registration) =>
      Promise.all(
        fresh.slice(0, 3).map((item) =>
          registration.showNotification(item.title, {
            body: item.body,
            icon: "/icon-192.png",
            tag: `nestloop-${item.id}`,
            data: { url: "/" },
          }),
        ),
      ),
    );
  }, [actorId, data?.notifications]);

  useEffect(() => {
    let active = true;
    const loadFull = async () => {
      try {
        const result = await apiBootstrap(actorId);
        if (!active) return;
        setData(result);
        setSaved(result.saved.includes(selectedListingId));
        activityCursor.current[actorId] = Date.now();
      } catch {
        // Keep the last successfully loaded state during temporary network failures.
      }
    };
    const loadActivity = async () => {
      const since = activityCursor.current[actorId];
      if (!since) return;
      try {
        const activity = await apiActivity(actorId, since);
        if (!active) return;
        activityCursor.current[actorId] = activity.serverTime;
        setData((current) => {
          if (!current) return current;
          const messages = new Map(current.messages.map((message) => [message.id, message]));
          for (const message of activity.messages) messages.set(message.id, message);
          const notifications = new Map(current.notifications.map((item) => [item.id, item]));
          for (const item of activity.notifications) notifications.set(item.id, item);
          return {
            ...current,
            messages: [...messages.values()].sort((a, b) => a.created_at - b.created_at),
            notifications: [...notifications.values()].sort((a, b) => b.created_at - a.created_at),
          };
        });
      } catch {
        // The next incremental or full refresh will retry.
      }
    };
    void loadFull();
    const activityInterval = window.setInterval(() => void loadActivity(), 5000);
    const fullInterval = window.setInterval(() => void loadFull(), 30000);
    return () => {
      active = false;
      window.clearInterval(activityInterval);
      window.clearInterval(fullInterval);
    };
  }, [actorId, selectedListingId]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mode") !== "operations") return;
    const timer = window.setTimeout(() => {
      setJourney("operations");
      setScreen("admin");
      window.scrollTo({ top: 0 });
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!data || listingDeepLinkHandled.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "operations") return;
    const listingId = params.get("listing")?.trim();
    if (!listingId) return;

    listingDeepLinkHandled.current = true;
    const timer = window.setTimeout(() => {
      setJourney("seeker");
      setSelectedListingId(listingId);
      setSelectedCommute(undefined);
      setSelectedFit(undefined);
      setScreen("listing");
      window.scrollTo({ top: 0 });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [data]);

  async function parseSearch() {
    try {
      const result = await apiAction<{ interpreted: SearchInterpretation }>({
        action: "search.parse",
        actorId: "demo-seeker",
        query: prompt,
      });
      setSearchInterpretation(result.interpreted);
      go("parsing");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not understand the search.");
    }
  }

  async function createListingDraft() {
    try {
      const result = await apiAction<ListingDraft>({
        action: "listing.draft",
        actorId: "demo-poster",
        sourceText: vacancyPost,
        locality: listingBasics.locality,
        availableFrom: listingBasics.availableFrom,
        photos: uploadedPhotos,
        videoUrl: listingVideoUrl || undefined,
      });
      setListingDraft(result);
      setUploadedPhotos(result.draft.photos ?? uploadedPhotos);
      go("draft");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not create the listing draft.");
    }
  }

  function continueToPostBasics() {
    const extracted = extractPosterBasics(vacancyPost);
    setListingBasics((current) => ({
      ...current,
      locality: current.locality.trim() || extracted.locality,
      availableFrom: current.availableFrom.trim() || extracted.availableFrom,
    }));
    go("post-basics");
  }

  async function recheckDraftEvidence(
    photos: EvidencePhoto[],
    confirmedClaimKeys: string[],
  ) {
    if (!listingDraft) return;
    try {
      const result = await apiAction<{ review: EvidenceReview }>({
        action: "listing.evidence.recheck",
        actorId: "demo-poster",
        subjectType: "draft",
        subjectId: listingDraft.id,
        sourceText: vacancyPost,
        facts: {
          privateBath: listingDraft.draft.privateBath,
          privateBalcony: listingDraft.draft.privateBalcony,
          furnished: listingDraft.draft.furnished ?? true,
        },
        photos: photos.map((photo) => ({
          id: photo.id,
          url: photo.url,
          ownerLabels: photo.ownerLabels,
          rejectedAiLabels: photo.rejectedAiLabels,
        })),
        confirmedClaimKeys,
      });
      setListingDraft({
        ...listingDraft,
        draft: {
          ...listingDraft.draft,
          evidenceReview: result.review,
        },
      });
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Could not recheck photo evidence.",
      );
    }
  }

  async function publishListingDraft() {
    try {
      const draft = listingDraft?.draft;
      if (!draft) {
        notify("Create and review the listing draft before publishing.");
        return;
      }
      let publishedListingId = editingListingId;
      if (editingListingId) {
        await apiAction({
          action: "listing.update",
          actorId: "demo-poster",
          listingId: editingListingId,
          title: draft.title,
          locality: draft.locality,
          description: vacancyPost,
          roomRentPaise: draft.roomRentPaise,
          effectiveMonthlyPaise: draft.effectiveMonthlyPaise,
          moveIn: listingBasics.availableFrom,
          privateBath: draft.privateBath,
          privateBalcony: draft.privateBalcony,
          photos: uploadedPhotos,
          videoUrl: listingVideoUrl || undefined,
        });
      } else {
        const result = await apiAction<{ id: string }>({
          action: "listing.publish",
          actorId: "demo-poster",
          draftId: listingDraft?.id,
          title: draft.title,
          locality: draft.locality,
          sourceText: vacancyPost,
          roomRentPaise: draft.roomRentPaise,
          effectiveMonthlyPaise: draft.effectiveMonthlyPaise,
          moveIn: draft.moveIn,
          privateBath: draft.privateBath,
          privateBalcony: draft.privateBalcony,
          photos: uploadedPhotos,
          videoUrl: listingVideoUrl || undefined,
        });
        publishedListingId = result.id;
      }
      if (publishedListingId) setSelectedListingId(publishedListingId);
      await refreshData("demo-poster", true);
      setEditingListingId(null);
      go("live");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not publish the listing.");
    }
  }

  async function discardListingDraft() {
    if (!listingDraft?.id) {
      go("post");
      return;
    }
    try {
      await apiAction({
        action: "listing.draft.discard",
        actorId: "demo-poster",
        draftId: listingDraft.id,
      });
      setListingDraft(null);
      notify("Draft discarded");
      go("post");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not discard the draft.");
    }
  }

  async function saveSearch(criteria?: {
    mustHaves: string[];
    preferences: string[];
    commuteAnchor?: string;
    travelMode?: TravelMode;
    timeBand?: TimeBand;
  }) {
    try {
      await apiAction({
        action: "search.save",
        actorId: "demo-seeker",
        query: prompt,
        filters: criteria
          ? {
              ...criteria,
              commuteAnchor:
                criteria.commuteAnchor ??
                searchInterpretation?.commuteAnchor?.query ??
                "",
              travelMode:
                criteria.travelMode ?? searchInterpretation?.travelMode ?? "driving",
              timeBand:
                criteria.timeBand ?? searchInterpretation?.timeBand ?? "now",
            }
          : {
              mustHaves: searchInterpretation?.mustHaves ?? [],
              preferences: searchInterpretation?.preferences ?? [],
              commuteAnchor: searchInterpretation?.commuteAnchor?.query ?? "",
              travelMode: searchInterpretation?.travelMode ?? "driving",
              timeBand: searchInterpretation?.timeBand ?? "now",
            },
      });
      await refreshData("demo-seeker", true);
      notify("Search saved");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not save the search.");
    }
  }

  function editListing(listing: ListingData) {
    setEditingListingId(listing.id);
    setVacancyPost(listing.sourceText || listing.description);
    setUploadedPhotos(listing.photos ?? []);
    setListingVideoUrl(listing.videoUrl ?? "");
    setListingBasics({
      locality: listing.locality,
      roomType: listing.room,
      availableFrom: listing.moveIn,
      posterRelationship: "Current household member",
    });
    go("post");
  }

  async function toggleSaved(listingId = selectedListingId) {
    setSaved((value) => !value);
    setToast(saved ? "Removed from saved rooms" : "Saved for later");
    window.setTimeout(() => setToast(""), 1800);
    try {
      await apiAction({
        action: "save.toggle",
        actorId: "demo-seeker",
        listingId,
      });
      await refreshData("demo-seeker", true);
    } catch (error) {
      setSaved((value) => !value);
      notify(error instanceof Error ? error.message : "Could not update saved rooms.");
    }
  }

  async function reserveExtra(extraId: string) {
    try {
      await apiAction({
        action: "extra.reserve",
        actorId: "demo-seeker",
        extraId,
      });
      await refreshData("demo-seeker", true);
      notify("Move-in extra reserved. Coordinate handover in chat.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not reserve this item.");
    }
  }

  const discoveryListings = data?.listings ?? [];
  const selectedListing =
    discoveryListings.find((listing) => listing.id === selectedListingId) ??
    data?.ownedListings.find((listing) => listing.id === selectedListingId);
  const ownedListing = data?.ownedListings[0];
  const selectedInterest = data?.interests.find(
    (interest) => interest.id === selectedInterestId,
  );
  const conversationListing =
    discoveryListings.find(
      (listing) => listing.id === selectedInterest?.listing_id,
    ) ?? data?.ownedListings.find(
      (listing) => listing.id === selectedInterest?.listing_id,
    ) ?? selectedListing;
  const settings =
    data?.settings ??
    ({
      preferences: ["Quiet evenings", "Non-smoking", "Shared cleaning"],
      alerts: { messages: true, visits: true, listingFreshness: true },
      privacy: { profileDiscoverable: true, preciseWorkplace: false },
    } satisfies PilotSettings);
  const unreadCount = data?.notifications.filter((item) => !item.read_at).length ?? 0;

  let view: ReactNode;
  switch (screen) {
    case "welcome": view = <WelcomeScreen startJourney={startJourney} resumeJourney={resumeJourney} />; break;
    case "search": view = <SearchScreen go={go} prompt={prompt} setPrompt={setPrompt} onParse={parseSearch} />; break;
    case "parsing": view = <ParsingScreen go={go} prompt={prompt} />; break;
    case "results": view = <ResultsScreen go={go} listings={discoveryListings} savedIds={data?.saved ?? []} toggleSaved={(listingId) => void toggleSaved(listingId)} openListing={(listingId, commute, fit) => { setSelectedListingId(listingId); setSelectedCommute(commute); setSelectedFit(fit); go("listing"); }} saveSearch={saveSearch} interpretation={searchInterpretation} />; break;
    case "listing": view = selectedListing ? <ListingScreen go={go} listing={{ ...selectedListing, fit: selectedFit ?? 0 }} saved={data?.saved.includes(selectedListing.id) ?? saved} toggleSaved={() => void toggleSaved(selectedListing.id)} commute={selectedCommute} extras={(data?.extras ?? []).filter((extra) => extra.listing_id === selectedListing.id && (extra.status === "available" || extra.reserved_by === "demo-seeker"))} reserveExtra={reserveExtra} beginInterest={beginInterest} /> : <MissingListingScreen go={go} />; break;
    case "interest": view = selectedListing ? <InterestScreen go={go} listingId={selectedListing.id} profile={data?.profile} onSent={() => { notify("Interest sent to the household"); void refreshData("demo-seeker", true); }} /> : <MissingListingScreen go={go} />; break;
    case "auth": view = <AuthScreen go={go} onError={notify} afterAuth={authDestination} actorId={actorId} />; break;
    case "profile-setup": view = <ProfileSetupScreen go={go} onError={notify} profile={data?.profile} />; break;
    case "inbox": view = <InboxScreen go={go} interests={data?.interests ?? []} messages={data?.messages ?? []} unreadCount={unreadCount} openInterest={(interestId) => { setSelectedInterestId(interestId); void apiAction({ action: "notification.read-all", actorId }); go("chat"); }} />; break;
    case "chat": view = selectedInterest && conversationListing ? <ChatScreen go={go} actorId={actorId} onError={notify} interestId={selectedInterest.id} initialMessages={data?.messages ?? []} listing={conversationListing} visit={data?.visits.find((item) => item.interest_id === selectedInterest.id)} onChanged={() => refreshData(actorId, true)} /> : <InboxScreen go={go} interests={data?.interests ?? []} messages={data?.messages ?? []} unreadCount={unreadCount} openInterest={(interestId) => { setSelectedInterestId(interestId); go("chat"); }} />; break;
    case "post": view = <PostScreen go={go} post={vacancyPost} setPost={setVacancyPost} photos={uploadedPhotos} setPhotos={setUploadedPhotos} videoUrl={listingVideoUrl} setVideoUrl={setListingVideoUrl} onError={notify} continueToBasics={continueToPostBasics} />; break;
    case "post-basics": view = <PostBasicsScreen go={go} createDraft={createListingDraft} basics={listingBasics} setBasics={setListingBasics} />; break;
    case "draft": view = <DraftScreen go={go} publishDraft={publishListingDraft} listingDraft={listingDraft} setListingDraft={setListingDraft} discardDraft={discardListingDraft} onSaved={() => notify("Draft saved")} recheckEvidence={recheckDraftEvidence} />; break;
    case "live": view = selectedListing ? <LiveScreen go={go} listing={selectedListing} /> : <PosterEmptyScreen go={go} navigate={navigateFromPoster} />; break;
    case "dashboard": view = ownedListing ? <DashboardScreen go={go} navigate={navigateFromPoster} onError={notify} listing={ownedListing} metrics={data?.dashboard ?? { views: ownedListing.views, interests: data?.interests.length ?? 0, visits: data?.visits.length ?? 0 }} interests={data?.interests ?? []} extras={(data?.extras ?? []).filter((extra) => extra.seller_id === "demo-poster")} openInterest={(interestId) => { setSelectedInterestId(interestId); go("interest-detail"); }} onEdit={() => editListing(ownedListing)} onChanged={() => refreshData("demo-poster", true)} /> : <PosterEmptyScreen go={go} navigate={navigateFromPoster} />; break;
    case "interest-detail": view = selectedInterest ? <InterestDetailScreen go={go} onError={notify} interest={selectedInterest} onChanged={() => refreshData("demo-poster", true)} /> : <PosterEmptyScreen go={go} navigate={navigateFromPoster} />; break;
    case "saved": view = <SavedScreen go={go} listings={discoveryListings} savedIds={data?.saved ?? []} openListing={(listingId) => { setSelectedListingId(listingId); setSelectedFit(undefined); go("listing"); }} />; break;
    case "profile": view = <ProfileScreen go={go} profile={data?.profile} settings={settings} notifications={data?.notifications ?? []} unreadCount={unreadCount} onError={notify} onChanged={() => refreshData("demo-seeker", true)} />; break;
    case "report": view = <ReportScreen go={go} onError={notify} actorId={actorId} subjectMessageId={data?.messages.find((message) => message.interest_id === selectedInterest?.id)?.id ?? data?.messages[0]?.id ?? "missing-message"} blockedUserId={actorId === "demo-seeker" ? "demo-poster" : "demo-seeker"} />; break;
    case "admin": view = <AdminScreen go={go} onError={notify} report={data?.reports[0]} onChanged={() => refreshData("demo-admin", true)} />; break;
  }

  return (
    <div className="prototype-stage">
      <div className="mobile-shell" data-testid="device-screen">
        <div data-screen={screen} data-journey={journey}>{view}</div>
        {dataLoading && <div className="data-sync" role="status">Refreshing…</div>}
        <div className="pilot-badge">Bellandur pilot · 18+</div>
        {toast && <div className="toast"><CheckCircle size={17} weight="fill" /> {toast}</div>}
      </div>
    </div>
  );
}
