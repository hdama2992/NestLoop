"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";

type View = "discover" | "post" | "inbox" | "dashboard" | "admin";

type Listing = {
  id: number;
  area: string;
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
  confirmed: string;
  fit: number;
  scene: string;
  tags: string[];
  description: string;
};

const listings: Listing[] = [
  {
    id: 1,
    area: "Bellandur · Green Glen Layout",
    title: "Sunlit room with a private balcony",
    rent: 18500,
    effective: 21340,
    deposit: "₹55,000",
    moveIn: "3 Aug",
    room: "Private, fully furnished",
    bath: "Attached bathroom",
    balcony: "Private balcony",
    household: "2 product designers · quiet weekdays",
    commute: "12 min to Ecoworld",
    confirmed: "Confirmed today",
    fit: 94,
    scene: "scene-sage",
    tags: ["Women only", "Non-smoking", "Cook + maid"],
    description:
      "A calm, bright room in a lived-in 3BHK. The current household keeps weekdays quiet, shares a cook and maid, and likes occasional weekend dinners.",
  },
  {
    id: 2,
    area: "Panathur · Kadubeesanahalli",
    title: "Work-friendly room near ORR",
    rent: 16000,
    effective: 19420,
    deposit: "₹48,000",
    moveIn: "10 Aug",
    room: "Private, semi-furnished",
    bath: "Shared with one",
    balcony: "Common balcony",
    household: "3 engineers · mixed work mode",
    commute: "9 min to Ecoworld",
    confirmed: "Confirmed yesterday",
    fit: 88,
    scene: "scene-clay",
    tags: ["Any gender", "Pet friendly", "Power backup"],
    description:
      "A practical room with a desk and wardrobe in a friendly, low-key household. Everyone works in tech and coordinates chores through a weekly rota.",
  },
  {
    id: 3,
    area: "HSR Layout · Sector 2",
    title: "Large room in a social 3BHK",
    rent: 20500,
    effective: 22980,
    deposit: "₹60,000",
    moveIn: "1 Sep",
    room: "Private, fully furnished",
    bath: "Attached bathroom",
    balcony: "No private balcony",
    household: "2 consultants · social weekends",
    commute: "24 min to Ecoworld",
    confirmed: "Confirmed 2 days ago",
    fit: 81,
    scene: "scene-gold",
    tags: ["Men only", "Guests okay", "Gym in society"],
    description:
      "The largest room in a spacious HSR flat. Best suited to someone who enjoys a social household while keeping work hours predictable.",
  },
  {
    id: 4,
    area: "Marathahalli · Yemalur",
    title: "Quiet ensuite room by the lake",
    rent: 19000,
    effective: 21850,
    deposit: "₹50,000",
    moveIn: "Immediately",
    room: "Private, semi-furnished",
    bath: "Attached bathroom",
    balcony: "Shared-access balcony",
    household: "2 analysts · early schedules",
    commute: "18 min to Ecoworld",
    confirmed: "Confirmed today",
    fit: 78,
    scene: "scene-blue",
    tags: ["Women only", "Vegetarian home", "Lake view"],
    description:
      "An airy room in a peaceful household with early work schedules. The apartment faces a lake and has a shared balcony off the living room.",
  },
];

const initialMessages = [
  {
    mine: false,
    text: "Hey Ananya — your profile looks like a strong fit. Would you like to visit this Saturday?",
    time: "10:14",
  },
  {
    mine: true,
    text: "Yes, 11:30 works for me. Is the monthly total inclusive of the cook and maid?",
    time: "10:19",
  },
  {
    mine: false,
    text: "Yes — ₹21,340 includes both. Electricity is separate and usually ₹700–900.",
    time: "10:23",
  },
];

const rupees = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);

async function persistPilotAction(payload: Record<string, unknown>) {
  try {
    await fetch("/api/pilot", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    // Pilot telemetry must never block the core experience.
  }
}

export function NestLoopApp() {
  const [view, setView] = useState<View>("discover");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Listing | null>(null);
  const [saved, setSaved] = useState<number[]>([2]);
  const [showInterest, setShowInterest] = useState(false);
  const [interestSent, setInterestSent] = useState(false);
  const [compiled, setCompiled] = useState(false);
  const [published, setPublished] = useState(false);
  const [messages, setMessages] = useState(initialMessages);
  const [message, setMessage] = useState("");
  const [filled, setFilled] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  const filteredListings = useMemo(() => {
    const normalized = query.toLowerCase().trim();
    if (!normalized) return listings;
    return listings.filter((listing) =>
      [
        listing.area,
        listing.title,
        listing.room,
        listing.bath,
        listing.balcony,
        listing.household,
        listing.tags.join(" "),
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalized),
    );
  }, [query]);

  function navigate(next: View) {
    setSelected(null);
    setShowInterest(false);
    setView(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function flash(text: string) {
    setToast(text);
    window.setTimeout(() => setToast(""), 2600);
  }

  function submitMessage(event: FormEvent) {
    event.preventDefault();
    const clean = message.trim();
    if (!clean) return;
    setMessages((current) => [
      ...current,
      { mine: true, text: clean, time: "Now" },
    ]);
    void persistPilotAction({ action: "message", body: clean });
    setMessage("");
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <button className="brand" onClick={() => navigate("discover")}>
          <span className="brand-mark" aria-hidden="true">
            n
          </span>
          <span>NestLoop</span>
        </button>
        <nav className="main-nav" aria-label="Primary navigation">
          {[
            ["discover", "Find a room"],
            ["post", "Post a vacancy"],
            ["inbox", "Inbox"],
            ["dashboard", "My listing"],
          ].map(([key, label]) => (
            <button
              className={view === key ? "nav-link active" : "nav-link"}
              key={key}
              onClick={() => navigate(key as View)}
            >
              {label}
              {key === "inbox" && <span className="notification-dot" />}
            </button>
          ))}
        </nav>
        <div className="header-actions">
          <span className="pilot-pill">Bellandur pilot · 18+</span>
          <button className="avatar" onClick={() => navigate("dashboard")}>
            RK
          </button>
        </div>
      </header>

      <main>
        {view === "discover" && !selected && (
          <Discover
            query={query}
            setQuery={setQuery}
            results={filteredListings}
            saved={saved}
            onSave={(id) =>
              setSaved((current) =>
                current.includes(id)
                  ? current.filter((item) => item !== id)
                  : [...current, id],
              )
            }
            onOpen={setSelected}
            onPost={() => navigate("post")}
          />
        )}

        {view === "discover" && selected && (
          <ListingDetail
            listing={selected}
            saved={saved.includes(selected.id)}
            onBack={() => setSelected(null)}
            onSave={() =>
              setSaved((current) =>
                current.includes(selected.id)
                  ? current.filter((item) => item !== selected.id)
                  : [...current, selected.id],
              )
            }
            onInterest={() => setShowInterest(true)}
          />
        )}

        {view === "post" && (
          <PostVacancy
            compiled={compiled}
            published={published}
            onCompile={() => setCompiled(true)}
            onPublish={() => {
              setPublished(true);
              void persistPilotAction({
                action: "publish",
                title: "Sunlit room with a private balcony",
              });
              flash("Vacancy published — your share link is ready.");
            }}
            onDashboard={() => navigate("dashboard")}
          />
        )}

        {view === "inbox" && (
          <Inbox
            messages={messages}
            message={message}
            setMessage={setMessage}
            onSubmit={submitMessage}
            onWhatsApp={() =>
              flash("WhatsApp handoff requested. Contact stays private until accepted.")
            }
            onVisit={() => flash("Visit proposed for Saturday at 11:30 AM.")}
          />
        )}

        {view === "dashboard" && (
          <Dashboard
            filled={filled}
            onFilled={() => {
              setFilled(true);
              void persistPilotAction({
                action: "filled",
                listingId: "demo-listing",
              });
              flash("Listing closed and removed from discovery.");
            }}
            onInbox={() => navigate("inbox")}
            onAdmin={() => navigate("admin")}
          />
        )}

        {view === "admin" && <Admin onBack={() => navigate("dashboard")} />}
      </main>

      {showInterest && selected && (
        <InterestSheet
          listing={selected}
          sent={interestSent}
          onClose={() => setShowInterest(false)}
            onSubmit={() => {
              setInterestSent(true);
              void persistPilotAction({
                action: "interest",
                listingId: `listing-${selected.id}`,
              });
            }}
          onInbox={() => {
            setShowInterest(false);
            navigate("inbox");
          }}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <span>✓</span> {toast}
        </div>
      )}
    </div>
  );
}

function Discover({
  query,
  setQuery,
  results,
  saved,
  onSave,
  onOpen,
  onPost,
}: {
  query: string;
  setQuery: (value: string) => void;
  results: Listing[];
  saved: number[];
  onSave: (id: number) => void;
  onOpen: (listing: Listing) => void;
  onPost: () => void;
}) {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">Rooms inside real, running homes</span>
          <h1>Find the room.<br />Understand the home.</h1>
          <p>
            Search the space, the people, and the true monthly cost—before
            spending your Saturday on visits.
          </p>
          <div className="smart-search">
            <span aria-hidden="true">⌕</span>
            <input
              aria-label="Search rooms"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Try “private balcony under ₹22k near Ecoworld”"
            />
            <button>Search</button>
          </div>
          <div className="quick-searches">
            <span>Popular:</span>
            {["Private bathroom", "Under ₹20k", "Quiet home", "Near Ecoworld"].map(
              (item) => (
                <button key={item} onClick={() => setQuery(item)}>
                  {item}
                </button>
              ),
            )}
          </div>
        </div>
        <div className="hero-orbit" aria-hidden="true">
          <div className="orbit-ring ring-one" />
          <div className="orbit-ring ring-two" />
          <div className="orbit-home">
            <span className="home-roof" />
            <span className="home-window one" />
            <span className="home-window two" />
            <span className="home-door" />
          </div>
          <div className="orbit-person person-one">A</div>
          <div className="orbit-person person-two">N</div>
          <div className="orbit-person person-three">R</div>
          <div className="orbit-note">94% household fit</div>
        </div>
      </section>

      <section className="trust-strip">
        <div><strong>Live, not stale</strong><span>Every vacancy reconfirmed weekly</span></div>
        <div><strong>True monthly cost</strong><span>Rent, maintenance and shared help</span></div>
        <div><strong>Household context</strong><span>Know routines and rules early</span></div>
      </section>

      <section className="discover-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow dark">Bellandur loop</span>
            <h2>Homes you can actually picture yourself in</h2>
            <p>{results.length} current vacancies · updated today</p>
          </div>
          <div className="filter-row">
            <button className="filter active">Best fit</button>
            <button className="filter">≤ ₹22k</button>
            <button className="filter">Private bath</button>
            <button className="filter">More filters <span>＋</span></button>
          </div>
        </div>

        <div className="listing-grid">
          {results.map((listing) => (
            <ListingCard
              key={listing.id}
              listing={listing}
              saved={saved.includes(listing.id)}
              onSave={() => onSave(listing.id)}
              onOpen={() => onOpen(listing)}
            />
          ))}
        </div>

        {results.length === 0 && (
          <div className="empty-state">
            <span>⌕</span>
            <h3>No exact matches yet</h3>
            <p>Try a locality or a simpler household preference.</p>
            <button className="primary-button" onClick={() => setQuery("")}>
              Clear search
            </button>
          </div>
        )}
      </section>

      <section className="poster-callout">
        <div>
          <span className="eyebrow">Leaving your shared home?</span>
          <h2>Fill the room without filling your inbox with noise.</h2>
          <p>
            Paste your existing post. NestLoop structures the details, totals
            the real cost, and helps your household review genuinely interested people.
          </p>
        </div>
        <button onClick={onPost}>Create a vacancy <span>→</span></button>
      </section>
    </>
  );
}

function ListingCard({
  listing,
  saved,
  onSave,
  onOpen,
}: {
  listing: Listing;
  saved: boolean;
  onSave: () => void;
  onOpen: () => void;
}) {
  return (
    <article className="listing-card">
      <button className={`listing-scene ${listing.scene}`} onClick={onOpen}>
        <span className="scene-wall" />
        <span className="scene-window" />
        <span className="scene-bed" />
        <span className="scene-rug" />
        <span className="fit-badge">{listing.fit}% fit</span>
        <span className="fresh-badge">● {listing.confirmed}</span>
      </button>
      <button
        className={saved ? "save-button saved" : "save-button"}
        onClick={onSave}
        aria-label={saved ? "Remove saved listing" : "Save listing"}
      >
        {saved ? "♥" : "♡"}
      </button>
      <button className="card-body" onClick={onOpen}>
        <span className="listing-area">{listing.area}</span>
        <h3>{listing.title}</h3>
        <div className="price-line">
          <strong>{rupees(listing.effective)}</strong><span>/ month total</span>
        </div>
        <p className="rent-note">{rupees(listing.rent)} room rent</p>
        <div className="feature-line">
          <span>{listing.bath}</span><span>{listing.balcony}</span>
        </div>
        <div className="household-line">
          <div className="mini-avatars"><i>R</i><i>M</i></div>
          <span>{listing.household}</span>
        </div>
        <div className="card-footer">
          <span>{listing.commute}</span>
          <strong>Move in {listing.moveIn}</strong>
        </div>
      </button>
    </article>
  );
}

function ListingDetail({
  listing,
  saved,
  onBack,
  onSave,
  onInterest,
}: {
  listing: Listing;
  saved: boolean;
  onBack: () => void;
  onSave: () => void;
  onInterest: () => void;
}) {
  return (
    <section className="detail-page">
      <button className="back-button" onClick={onBack}>← Back to rooms</button>
      <div className="detail-gallery">
        <div className={`detail-main-scene ${listing.scene}`}>
          <span className="scene-wall" /><span className="scene-window" />
          <span className="scene-bed" /><span className="scene-rug" />
          <span className="photo-label">Room · poster confirmed</span>
        </div>
        <div className="detail-side-scenes">
          <div className="mini-scene kitchen"><span>Shared kitchen</span></div>
          <div className="mini-scene balcony"><span>Private balcony</span></div>
        </div>
      </div>
      <div className="detail-layout">
        <div className="detail-content">
          <span className="eyebrow dark">{listing.area}</span>
          <h1>{listing.title}</h1>
          <div className="detail-meta">
            <span>● {listing.confirmed}</span><span>{listing.fit}% household fit</span>
            <span>{listing.commute}</span>
          </div>
          <p className="detail-intro">{listing.description}</p>

          <div className="detail-section">
            <h2>The room</h2>
            <div className="fact-grid">
              <Fact icon="▣" title={listing.room} text="Poster confirmed" />
              <Fact icon="◫" title={listing.bath} text="Shown in media" />
              <Fact icon="☀" title={listing.balcony} text="Private access confirmed" />
              <Fact icon="↗" title="Good daylight" text="Poster claim · east facing" />
            </div>
          </div>

          <div className="detail-section">
            <h2>The household</h2>
            <div className="household-profile">
              <div className="large-avatars"><i>R</i><i>M</i></div>
              <div>
                <h3>Rhea & Meera</h3>
                <p>Product designers · hybrid work · early-ish sleepers</p>
              </div>
              <span className="co-confirmed">✓ Co-occupant confirmed</span>
            </div>
            <div className="rule-tags">
              {["Quiet after 11 PM", "Guests with a heads-up", "Non-smoking", "Shared Sunday reset"].map(
                (tag) => <span key={tag}>{tag}</span>,
              )}
            </div>
          </div>

          <div className="detail-section">
            <h2>What the month really costs</h2>
            <div className="cost-table">
              <div><span>Room rent</span><strong>{rupees(listing.rent)}</strong></div>
              <div><span>Maintenance</span><strong>₹1,200</strong></div>
              <div><span>Cook + maid share</span><strong>₹1,640</strong></div>
              <div className="cost-total"><span>Effective monthly cost</span><strong>{rupees(listing.effective)}</strong></div>
            </div>
            <p className="cost-note">Electricity is usage-based and not included. Typical share: ₹700–900/month.</p>
          </div>
        </div>

        <aside className="interest-card">
          <div><strong>{rupees(listing.effective)}</strong><span>/ month total</span></div>
          <p>{listing.deposit} deposit · move in {listing.moveIn}</p>
          <div className="fit-summary">
            <span>{listing.fit}%</span>
            <div><strong>Strong household fit</strong><small>Based on 7 shared preferences</small></div>
          </div>
          <button className="primary-button wide" onClick={onInterest}>I’m interested</button>
          <button className="secondary-button wide" onClick={onSave}>
            {saved ? "♥ Saved" : "♡ Save for later"}
          </button>
          <small className="safety-note">Never transfer a deposit before visiting and reviewing written terms.</small>
        </aside>
      </div>
    </section>
  );
}

function Fact({ icon, title, text }: { icon: string; title: string; text: string }) {
  return (
    <div className="fact"><span>{icon}</span><div><strong>{title}</strong><small>{text}</small></div></div>
  );
}

function InterestSheet({
  listing,
  sent,
  onClose,
  onSubmit,
  onInbox,
}: {
  listing: Listing;
  sent: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onInbox: () => void;
}) {
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Send interest to household">
      <div className="interest-sheet">
        <button className="sheet-close" onClick={onClose} aria-label="Close">×</button>
        {!sent ? (
          <>
            <span className="eyebrow dark">One thoughtful introduction</span>
            <h2>Interested in this room?</h2>
            <p>Your profile is shared only with this household.</p>
            <div className="interest-fit">
              <strong>{listing.fit}% fit</strong>
              <span>Move-in, budget and 5 household preferences align</span>
            </div>
            <label>Move-in date<input type="date" defaultValue="2026-08-03" /></label>
            <label>Workplace / usual commute<input defaultValue="Ecoworld, Bellandur" /></label>
            <label>Introduce yourself<textarea defaultValue="Hey! I’m Ananya, a product analyst working near Ecoworld. I keep weekdays quiet and enjoy cooking with flatmates on weekends." /></label>
            <label className="check-row"><input type="checkbox" defaultChecked /> I confirm that I am 18 or older.</label>
            <button className="primary-button wide" onClick={onSubmit}>Send interest</button>
          </>
        ) : (
          <div className="success-state">
            <span>✓</span>
            <h2>Interest sent</h2>
            <p>The household can reply in NestLoop. Your phone number stays private until you both choose to share it.</p>
            <button className="primary-button wide" onClick={onInbox}>Open conversation</button>
            <button className="secondary-button wide" onClick={onClose}>Keep browsing</button>
          </div>
        )}
      </div>
    </div>
  );
}

function PostVacancy({
  compiled,
  published,
  onCompile,
  onPublish,
  onDashboard,
}: {
  compiled: boolean;
  published: boolean;
  onCompile: () => void;
  onPublish: () => void;
  onDashboard: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState<string[]>([]);

  async function uploadMedia(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    const form = new FormData();
    files.forEach((file) => form.append("files", file));
    try {
      const response = await fetch("/api/media", {
        method: "POST",
        body: form,
      });
      const data = (await response.json()) as {
        uploaded?: Array<{ name: string }>;
      };
      setUploaded(data.uploaded?.map((item) => item.name) ?? []);
    } finally {
      setUploading(false);
    }
  }

  if (published) {
    return (
      <section className="publish-success">
        <div className="success-loop">n</div>
        <span className="eyebrow dark">Your vacancy is live</span>
        <h1>One link. Every useful detail.</h1>
        <p>Share it where people already search. Interested people and conversations return to NestLoop.</p>
        <div className="share-link"><span>nestloop.in/r/green-glen-sunlit-room</span><button>Copy link</button></div>
        <div className="share-actions"><button>Share on WhatsApp</button><button>Share to Facebook</button></div>
        <button className="text-button" onClick={onDashboard}>Go to listing dashboard →</button>
      </section>
    );
  }

  return (
    <section className="post-page">
      <div className="post-heading">
        <span className="eyebrow dark">Smart flat-filling</span>
        <h1>Turn your existing post into a page people can trust.</h1>
        <p>Paste what you already wrote. NestLoop will organise it—you stay in control of every fact.</p>
      </div>
      <div className="post-layout">
        <div className="post-form-card">
          <div className="step-line"><span className="active">1</span><i /><span className={compiled ? "active" : ""}>2</span><i /><span>3</span></div>
          {!compiled ? (
            <>
              <label className="large-label">Paste your current vacancy post</label>
              <textarea
                className="post-input"
                defaultValue={"Room available in a fully furnished 3BHK in Green Glen Layout, Bellandur. Private balcony and attached bathroom. Rent 18.5k + 1.2k maintenance. Cook and maid around 1640 per person. Available from Aug 3. Looking for a working professional who is clean and non-smoking."}
              />
              <div className="upload-zone">
                <span>＋</span><div><strong>Add room and shared-home photos</strong><small>JPG or PNG · up to 8 MB each</small></div>
                <label className="upload-button">
                  {uploading
                    ? "Uploading…"
                    : uploaded.length
                      ? `${uploaded.length} added`
                      : "Choose photos"}
                  <input
                    type="file"
                    name="files"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={uploadMedia}
                  />
                </label>
              </div>
              <label className="check-row"><input type="checkbox" defaultChecked /> I have permission to publish this content and media.</label>
              <button className="primary-button wide" onClick={onCompile}>Structure my listing <span>→</span></button>
            </>
          ) : (
            <>
              <div className="compiler-heading"><div><span>✓</span><strong>Draft ready</strong><small>8 facts found · 2 questions need you</small></div><button onClick={() => window.location.reload()}>Start over</button></div>
              <div className="review-group">
                <h3>The room <span>3 confirmed</span></h3>
                <ReviewField label="Occupancy" value="Private room" source="From your post" />
                <ReviewField label="Bathroom" value="Attached, private" source="From your post" />
                <ReviewField label="Balcony" value="Private balcony" source="Needs confirmation" warning />
              </div>
              <div className="review-group">
                <h3>True monthly cost <span>Calculated</span></h3>
                <ReviewField label="Room rent" value="₹18,500" source="Monthly" />
                <ReviewField label="Maintenance" value="₹1,200" source="Monthly" />
                <ReviewField label="Cook + maid share" value="₹1,640" source="Per person" />
                <div className="calculated-total"><span>Effective monthly cost</span><strong>₹21,340</strong></div>
              </div>
              <label className="check-row"><input type="checkbox" defaultChecked /> I confirm these details are current and accurate.</label>
              <button className="primary-button wide" onClick={onPublish}>Confirm and publish</button>
            </>
          )}
        </div>
        <aside className="post-aside">
          <span className="aside-number">15 min</span>
          <h3>From post to shareable page</h3>
          <ol><li><span>1</span>We separate room, home and household facts.</li><li><span>2</span>You resolve anything unclear.</li><li><span>3</span>Your page expires unless reconfirmed weekly.</li></ol>
          <div className="privacy-card"><strong>Built for trust</strong><p>Exact address, phone number and occupant identities stay private.</p></div>
        </aside>
      </div>
    </section>
  );
}

function ReviewField({ label, value, source, warning }: { label: string; value: string; source: string; warning?: boolean }) {
  return (
    <div className={warning ? "review-field warning" : "review-field"}>
      <span>{label}</span><strong>{value}</strong><small>{warning ? "!" : "✓"} {source}</small><button>Edit</button>
    </div>
  );
}

function Inbox({
  messages,
  message,
  setMessage,
  onSubmit,
  onWhatsApp,
  onVisit,
}: {
  messages: typeof initialMessages;
  message: string;
  setMessage: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onWhatsApp: () => void;
  onVisit: () => void;
}) {
  return (
    <section className="inbox-page">
      <div className="inbox-heading"><div><span className="eyebrow dark">Conversations</span><h1>Move the right people forward.</h1></div><button className="secondary-button">Conversation settings</button></div>
      <div className="inbox-layout">
        <aside className="conversation-list">
          <div className="inbox-search">⌕ <input placeholder="Search conversations" /></div>
          <button className="conversation active"><span className="person-avatar coral">A</span><div><strong>Ananya S.</strong><small>Sunlit room · 94% fit</small><p>Yes, 11:30 works for me…</p></div><time>10:19</time></button>
          <button className="conversation"><span className="person-avatar teal">V</span><div><strong>Vikram P.</strong><small>Work-friendly room · 88% fit</small><p>Can I visit on Sunday?</p></div><time>Yesterday</time></button>
          <button className="conversation"><span className="person-avatar gold">S</span><div><strong>Sana M.</strong><small>Sunlit room · 79% fit</small><p>Interested in the room</p></div><time>Mon</time></button>
        </aside>
        <div className="chat-panel">
          <div className="chat-header">
            <div className="seeker-identity"><span className="person-avatar coral">A</span><div><strong>Ananya Sharma</strong><small>Product analyst · Ecoworld · 94% fit</small></div></div>
            <div className="chat-actions"><button onClick={onVisit}>Propose visit</button><button onClick={onWhatsApp}>WhatsApp ↗</button><button aria-label="More actions">•••</button></div>
          </div>
          <div className="interest-summary">
            <div><span>Move-in</span><strong>3 Aug</strong></div><div><span>Budget</span><strong>₹22k</strong></div><div><span>Work mode</span><strong>Hybrid</strong></div><div><span>Hard conflicts</span><strong className="good">None</strong></div>
          </div>
          <div className="message-stream">
            <div className="day-label">Today</div>
            {messages.map((item, index) => (
              <div className={item.mine ? "message mine" : "message"} key={`${item.time}-${index}`}>
                <p>{item.text}</p><time>{item.time}</time>
              </div>
            ))}
          </div>
          <div className="visit-prompt">
            <span>▦</span>
            <div>
              <strong>Ready for the next step?</strong>
              <small>Propose a visit without sharing your exact address yet.</small>
            </div>
            <button
              onClick={() => {
                void persistPilotAction({
                  action: "visit",
                  interestRequestId: "demo-interest",
                });
                onVisit();
              }}
            >
              Choose a time
            </button>
          </div>
          <form className="message-form" onSubmit={onSubmit}>
            <input aria-label="Write a message" value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Write a message…" />
            <button type="submit" aria-label="Send message">↑</button>
          </form>
          <p className="chat-safety">Keep deposits and sensitive documents outside chat until after an in-person visit.</p>
        </div>
      </div>
    </section>
  );
}

function Dashboard({
  filled,
  onFilled,
  onInbox,
  onAdmin,
}: {
  filled: boolean;
  onFilled: () => void;
  onInbox: () => void;
  onAdmin: () => void;
}) {
  return (
    <section className="dashboard-page">
      <div className="dashboard-heading">
        <div><span className="eyebrow dark">Poster dashboard</span><h1>Your room-filling loop</h1><p>Green Glen Layout · published 2 days ago</p></div>
        <div className="dashboard-actions"><button className="secondary-button">Share listing</button><button className="primary-button" disabled={filled} onClick={onFilled}>{filled ? "✓ Room filled" : "Mark as filled"}</button></div>
      </div>
      {filled && <div className="closed-banner"><strong>Vacancy closed</strong><span>The listing is no longer visible in search. Household details are saved for the next vacancy.</span></div>}
      <div className="metric-grid">
        <div><span>Listing views</span><strong>184</strong><small>↑ 28% since yesterday</small></div>
        <div><span>Interested people</span><strong>12</strong><small>8 meet hard constraints</small></div>
        <div><span>Visits</span><strong>3</strong><small>2 confirmed · 1 proposed</small></div>
        <div><span>Freshness</span><strong>5d</strong><small>until reconfirmation</small></div>
      </div>
      <div className="dashboard-grid">
        <div className="interests-card">
          <div className="card-heading"><div><h2>Interested people</h2><p>Sorted by household fit and recency</p></div><button onClick={onInbox}>Open inbox →</button></div>
          <div className="seeker-row"><span className="person-avatar coral">A</span><div><strong>Ananya Sharma</strong><small>Product analyst · 94% fit</small></div><span className="status visit">Visit proposed</span><button onClick={onInbox}>Review</button></div>
          <div className="seeker-row"><span className="person-avatar teal">V</span><div><strong>Vikram Patel</strong><small>Engineer · 88% fit</small></div><span className="status shortlist">Shortlisted</span><button onClick={onInbox}>Review</button></div>
          <div className="seeker-row"><span className="person-avatar gold">S</span><div><strong>Sana Mirza</strong><small>Consultant · 79% fit</small></div><span className="status received">New interest</span><button onClick={onInbox}>Review</button></div>
        </div>
        <aside className="freshness-card">
          <span className="eyebrow dark">Listing health</span>
          <div className="health-ring"><strong>92</strong><span>Excellent</span></div>
          <ul><li><span>✓</span>All costs confirmed</li><li><span>✓</span>Room and home separated</li><li><span>✓</span>Confirmed 2 days ago</li><li><span>＋</span>Add co-occupant confirmation</li></ul>
          <button className="secondary-button wide">Reconfirm now</button>
        </aside>
      </div>
      <button className="admin-link" onClick={onAdmin}>Open pilot moderation console →</button>
    </section>
  );
}

function Admin({ onBack }: { onBack: () => void }) {
  return (
    <section className="admin-page">
      <button className="back-button" onClick={onBack}>← Back to dashboard</button>
      <div className="admin-heading"><div><span className="eyebrow dark">Pilot operations</span><h1>Moderation and freshness</h1><p>Founder-owned queue · target response within 24 hours</p></div><span className="live-ops">● Operations online</span></div>
      <div className="metric-grid compact">
        <div><span>Open reports</span><strong>2</strong><small>1 high priority</small></div>
        <div><span>Overdue listings</span><strong>4</strong><small>Hidden from search</small></div>
        <div><span>Possible duplicates</span><strong>3</strong><small>Awaiting review</small></div>
        <div><span>Median response</span><strong>3h</strong><small>Within pilot target</small></div>
      </div>
      <div className="moderation-table">
        <div className="moderation-head"><span>Case</span><span>Signal</span><span>Reported</span><span>Status</span><span /></div>
        <div><span><strong>#104</strong><small>Green Glen room</small></span><span className="priority high">Possible broker</span><span>42 min ago</span><span>Open</span><button>Review</button></div>
        <div><span><strong>#103</strong><small>Panathur room</small></span><span className="priority">Duplicate media</span><span>3 hours ago</span><span>Triaged</span><button>Review</button></div>
        <div><span><strong>#101</strong><small>HSR room</small></span><span className="priority mild">Incorrect cost</span><span>Yesterday</span><span>Open</span><button>Review</button></div>
      </div>
    </section>
  );
}
