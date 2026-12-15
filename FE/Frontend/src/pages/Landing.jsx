import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { destination, useAuth } from '../lib/auth';
import { Modal, Theme } from '../components/Common';
import LandingWarehouse from '../components/LandingWarehouse';
import useLandingMotion from '../components/useLandingMotion';
import '../styles/landing.css';

function Mark({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 32 36" fill="none" aria-hidden="true">
      <path d="M16 2 30 10v16L16 34 2 26V10Z" stroke="currentColor" strokeWidth="2" />
      <path d="m2 10 14 8 14-8M16 18v16M9 6l14 8" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
function LineIcon({ name, size = 22 }) {
  const paths = {
    box: 'M12 3 3 8v9l9 5 9-5V8ZM3 8l9 5 9-5M12 13v9M7.5 5.5l9 5',
    layers: 'm12 3 10 6-10 6L2 9Zm-10 11 10 6 10-6M2 19l10 6 10-6',
    warehouse: 'M3 21V8l9-5 9 5v13M3 21h18M7 21V11h10v10M7 15h10M7 18h10',
    check: 'm5 12 4 4L19 6',
    shield: 'M12 3 3 7v6c0 5 9 9 9 9s9-4 9-9V7ZM8 12l3 3 5-6',
    move: 'M3 12h18m-4-4 4 4-4 4M7 8l-4 4 4 4',
    scan: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M7 7v10m4-10v10m3-10v10m3-10v10',
    sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    moon: 'M20.8 13A9 9 0 0 1 11 3.2 9 9 0 1 0 20.8 13Z',
    menu: 'M4 6h16M4 12h16M4 18h16',
    close: 'm6 6 12 12M6 18 18 6',
    pause: 'M8 5v14M16 5v14',
    play: 'm8 5 11 7-11 7Z',
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 26"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] || paths.box} />
    </svg>
  );
}

const workflow = [
  {
    label: 'Bring your stock in.',
    tag: 'RECEIVE',
    icon: 'scan',
    text: 'Record the product, quantity, dimensions and weight. Start with the details that make a good placement possible.',
    detail: 'A clear record from the moment stock arrives.',
  },
  {
    label: 'Give it the right space.',
    tag: 'ALLOCATE',
    icon: 'box',
    text: 'Check available volume, weight limits, fragility and pick velocity. Allocate suitable space and keep capacity exceptions visible.',
    detail: 'Capacity checked. Placement explained.',
  },
  {
    label: 'See it. Move it. Stay in control.',
    tag: 'MANAGE',
    icon: 'move',
    text: 'Inspect racks in 2D or 3D, relocate units and record stock leaving the floor. Keep the movement connected to the warehouse.',
    detail: 'A shared view of where your inventory belongs.',
  },
];
const examples = Array.from({ length: 24 }, (_, index) => ({
  id: `A-${String(index + 1).padStart(2, '0')}`,
  occupied: index % 4 !== 0 && index !== 11,
  fill: index % 4 === 0 || index === 11 ? 0 : [42, 68, 86][index % 3],
  product: index % 2 ? 'Packaging supplies' : 'Storage cartons',
}));
const questions = [
  [
    'What is NEXVAULT?',
    'NEXVAULT is a warehouse management and slot allocation system for companies that own or operate their facilities. It brings stock placement, warehouse capacity, inventory movements and spatial visibility into one workspace.',
  ],
  [
    'How do I get started?',
    'Create a company account. Once your application is reviewed and approved, you can access your company workspace and request your warehouse setup. Existing supervisors can sign in to their warehouse workspace.',
  ],
  [
    'Can my company manage multiple warehouses?',
    'Yes. The company workspace brings your facilities together, with individual warehouse views and a tracked process for requesting additional facilities.',
  ],
  [
    'What does the allocation engine check?',
    'The current rules consider available volume, weight capacity, fragility and pick velocity. Stock that cannot be placed stays in a visible waiting queue. Volume capacity alone is not a guarantee of physical packing fit.',
  ],
  [
    'Are the AI and simulation features available now?',
    'They are planned additions. The current product includes warehouse allocation, inventory movements, company oversight and interactive 3D occupancy. The warehouse animation on this page is an illustration, not a live simulation.',
  ],
];

function WarehousePreview() {
  const [view, setView] = useState('floor');
  const [selected, setSelected] = useState(examples[2]);
  return (
    <div className="lp-preview" data-reveal>
      <div className="lp-preview-bar">
        <div>
          <Mark />
          <span>
            North warehouse <small>Illustrative preview</small>
          </span>
        </div>
        <div className="lp-preview-tabs" role="group" aria-label="Warehouse preview view">
          <button type="button" aria-pressed={view === 'floor'} onClick={() => setView('floor')}>
            Floor plan
          </button>
          <button
            type="button"
            aria-pressed={view === 'spatial'}
            onClick={() => setView('spatial')}
          >
            Spatial view
          </button>
        </div>
      </div>
      <div className="lp-preview-content">
        <div className="lp-preview-floor">
          <span className="lp-preview-zone">STORAGE ZONE A</span>
          <div className="lp-slot-grid" data-view={view}>
            {examples.map((slot) => (
              <button
                key={slot.id}
                type="button"
                className={
                  'lp-example-slot ' +
                  (slot.occupied ? 'is-occupied ' : '') +
                  (selected.id === slot.id ? 'is-selected' : '')
                }
                aria-label={`Inspect example slot ${slot.id}`}
                aria-pressed={selected.id === slot.id}
                onClick={() => setSelected(slot)}
              >
                <span>{slot.id}</span>
                <i aria-hidden="true" />
              </button>
            ))}
          </div>
          <div className="lp-preview-dock">
            <span /> RECEIVING &amp; DISPATCH <span />
          </div>
        </div>
        <div className="lp-preview-detail" aria-live="polite" aria-atomic="true">
          <span className="lp-eyebrow">LOCATION DETAIL</span>
          <div className="lp-preview-slot-name">
            {selected.id}
            <span>{selected.occupied ? 'In use' : 'Available'}</span>
          </div>
          <p>{selected.occupied ? selected.product : 'Ready for suitable incoming stock.'}</p>
          <div className="lp-preview-fill">
            <span>Volume fill</span>
            <strong>{selected.fill}%</strong>
          </div>
          <div className="lp-preview-meter">
            <span style={{ width: `${selected.fill}%` }} />
          </div>
          <div className="lp-preview-tip">
            <LineIcon name="check" size={18} />
            <span>
              {selected.occupied
                ? 'Placement and stock in one view.'
                : 'Free capacity is easy to find.'}
            </span>
          </div>
          <p className="lp-preview-disclaimer">Sample data only. Select a location to explore.</p>
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  const { user, ready, sessionError } = useAuth();
  const workspace = user && ready && !sessionError ? destination(user.role) : null;
  const root = useRef(null);
  const { reducedMotion, activeStep, activeSection } = useLandingMotion(root);
  const [menuOpen, setMenuOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [open, setOpen] = useState(false);
  const [accessStep, setAccessStep] = useState('root');
  const [openQuestion, setOpenQuestion] = useState(null);
  const [dark, setDark] = useState(() => localStorage.getItem('nexvault-theme') === 'dark');
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    localStorage.setItem('nexvault-theme', dark ? 'dark' : 'light');
  }, [dark]);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [menuOpen]);
  useEffect(() => {
    const description = document.querySelector('meta[name="description"]');
    const before = description?.content;
    if (description)
      description.content =
        'Bring warehouse stock, capacity and inventory movements into one clear workspace. Explore NEXVAULT allocation and interactive 3D warehouse visibility.';
    return () => {
      if (description) description.content = before;
    };
  }, []);
  const links = [
    ['capabilities', 'Product'],
    ['workflow', 'How it works'],
    ['future', 'What’s next'],
    ['faq', 'Questions'],
  ];
  const animationPaused = paused || reducedMotion;
  return (
    <Theme name="styles" title="Warehouse management, in good order">
      <div className="nv-landing" ref={root} data-paused={animationPaused}>
        <a className="lp-skip" href="#main-content">
          Skip to content
        </a>
        <header className="lp-header">
          <div className="lp-container lp-header-inner">
            <a className="lp-brand" href="#top" aria-label="NEXVAULT home">
              <Mark />
              <span>
                NEX<span>VAULT</span>
              </span>
            </a>
            <nav
              id="landing-navigation"
              className="lp-nav"
              aria-label="Main navigation"
              data-open={menuOpen}
            >
              {links.map(([id, label]) => (
                <a
                  key={id}
                  href={'#' + id}
                  aria-current={activeSection === id ? 'location' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {label}
                </a>
              ))}
              <Link
                className="lp-mobile-signin"
                to={workspace || '/signin'}
                onClick={() => setMenuOpen(false)}
              >
                {workspace ? 'Open workspace' : 'Sign in'}
              </Link>
            </nav>
            <div className="lp-header-actions">
              <button
                type="button"
                className="lp-icon-button lp-theme-toggle"
                aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
                onClick={() => setDark(!dark)}
              >
                <LineIcon name={dark ? 'sun' : 'moon'} size={19} />
              </button>
              {!workspace && (
                <Link className="lp-signin" to="/signin">
                  Sign in
                </Link>
              )}
              <Link
                className="lp-button lp-button--small lp-header-cta"
                to={workspace || '/signup'}
              >
                {workspace ? 'Open workspace' : 'Create account'}
              </Link>
              <button
                type="button"
                className="lp-icon-button lp-menu-toggle"
                aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
                aria-expanded={menuOpen}
                aria-controls="landing-navigation"
                onClick={() => setMenuOpen(!menuOpen)}
              >
                <LineIcon name={menuOpen ? 'close' : 'menu'} />
              </button>
            </div>
          </div>
          <div className="lp-reading-progress" aria-hidden="true" />
        </header>

        <main id="main-content">
          <section
            className="lp-hero lp-container"
            id="top"
            data-nav-section
            aria-labelledby="landing-title"
          >
            <div className="lp-hero-copy">
              <span className="lp-eyebrow lp-hero-eyebrow">
                <span /> A CLEARER WAY TO WAREHOUSE
              </span>
              <h1 id="landing-title">
                Your warehouse.
                <br />
                <em>In good order.</em>
              </h1>
              <p className="lp-hero-description">
                Bring stock, space and warehouse teams into one clear workspace. Know what’s stored,
                where it belongs and what needs your attention.
              </p>
              <div className="lp-hero-actions">
                <Link className="lp-button" to="/signup">
                  Create company account
                </Link>
                <a className="lp-text-link" href="#system">
                  <span className="lp-play-icon">
                    <LineIcon name="play" size={15} />
                  </span>
                  Explore the warehouse
                </a>
              </div>
              <div className="lp-hero-notes">
                <span>
                  <LineIcon name="check" size={16} /> Your facilities. One workspace.
                </span>
                <span>
                  <LineIcon name="check" size={16} /> Capacity-aware placement.
                </span>
              </div>
            </div>
            <figure
              className="lp-hero-scene"
              data-animated-scene
              aria-label="Illustrative warehouse workflow"
            >
              <div className="lp-scene-topline">
                <span>WAREHOUSE / A CONNECTED VIEW</span>
                <span className="lp-scene-symbol">
                  <Mark />
                </span>
              </div>
              <LandingWarehouse />
              <div className="lp-scene-note">
                <span className="lp-note-icon">
                  <LineIcon name="check" size={17} />
                </span>
                <div>
                  <strong>Room for the right stock.</strong>
                  <span>Capacity-aware allocation</span>
                </div>
              </div>
              <figcaption>
                <span>Illustrative workflow · not live inventory</span>
                <button
                  type="button"
                  className="lp-motion-toggle"
                  aria-pressed={animationPaused}
                  disabled={reducedMotion}
                  onClick={() => setPaused(!paused)}
                  aria-label={
                    reducedMotion
                      ? 'Animations paused for reduced motion'
                      : paused
                        ? 'Resume warehouse animation'
                        : 'Pause warehouse animation'
                  }
                >
                  <LineIcon name={animationPaused ? 'play' : 'pause'} size={15} />
                  {reducedMotion ? 'Reduced motion' : paused ? 'Resume' : 'Pause'}
                </button>
              </figcaption>
            </figure>
          </section>

          <div className="lp-value-strip" id="impact">
            <div className="lp-container">
              <p>
                Less searching.
                <br />
                <strong>More knowing.</strong>
              </p>
              <span>
                <LineIcon name="warehouse" /> Multiple warehouses
              </span>
              <span>
                <LineIcon name="box" /> Smarter stock placement
              </span>
              <span>
                <LineIcon name="layers" /> 2D &amp; 3D visibility
              </span>
              <span>
                <LineIcon name="shield" /> Company-scoped access
              </span>
            </div>
          </div>

          <section
            className="lp-section lp-container lp-capabilities"
            id="capabilities"
            data-nav-section
            aria-labelledby="capabilities-title"
          >
            <div className="lp-section-heading" data-reveal>
              <div>
                <span className="lp-eyebrow">SPACE. STOCK. PERSPECTIVE.</span>
                <h2 id="capabilities-title">
                  A clearer floor.
                  <br />
                  <em>A calmer operation.</em>
                </h2>
              </div>
              <p>
                When the details belong together, the bigger picture makes sense. Keep the warehouse
                in view, from a single slot to your company’s facilities.
              </p>
            </div>
            <div className="lp-capability-grid">
              <article className="lp-capability" data-reveal style={{ '--lp-delay': '0ms' }}>
                <div className="lp-feature-art lp-feature-art--placement" aria-hidden="true">
                  <div className="lp-placement-grid">
                    {Array.from({ length: 12 }, (_, index) => (
                      <span
                        key={index}
                        className={
                          index === 5
                            ? 'lp-placement-target'
                            : index % 3
                              ? 'lp-placement-filled'
                              : ''
                        }
                      />
                    ))}
                  </div>
                  <div className="lp-placement-box">
                    <Mark />
                  </div>
                </div>
                <span className="lp-eyebrow">THOUGHTFUL PLACEMENT</span>
                <h3>Put capacity to work.</h3>
                <p>
                  Allocate stock against available volume, weight limits and handling rules. Keep
                  goods waiting for space visible.
                </p>
              </article>
              <article className="lp-capability" data-reveal style={{ '--lp-delay': '90ms' }}>
                <div className="lp-feature-art lp-feature-art--visibility" aria-hidden="true">
                  <div className="lp-mini-racks">
                    <span />
                    <span />
                    <span />
                  </div>
                  <span className="lp-mini-location">RACK A / SLOT 03</span>
                </div>
                <span className="lp-eyebrow">SPATIAL CLARITY</span>
                <h3>Know the lay of the land.</h3>
                <p>
                  Inspect stock by rack and slot. Move between the floor plan and interactive 3D
                  occupancy with the same warehouse context.
                </p>
              </article>
              <article className="lp-capability" data-reveal style={{ '--lp-delay': '180ms' }}>
                <div className="lp-feature-art lp-feature-art--movement" aria-hidden="true">
                  <span className="lp-flow-node">
                    <LineIcon name="box" />
                  </span>
                  <span className="lp-mini-track">
                    <i />
                  </span>
                  <span className="lp-flow-node">
                    <LineIcon name="warehouse" />
                  </span>
                  <span className="lp-art-caption">RECEIVE · PLACE · MOVE</span>
                </div>
                <span className="lp-eyebrow">CONNECTED INVENTORY</span>
                <h3>Follow every movement.</h3>
                <p>
                  Receive, relocate and remove stock through recorded actions. Bring company
                  oversight and warehouse operations together.
                </p>
              </article>
            </div>
          </section>

          <section
            className="lp-workflow-section"
            id="workflow"
            data-nav-section
            aria-labelledby="workflow-title"
          >
            <div className="lp-container lp-workflow-layout">
              <div className="lp-workflow-sticky" data-reveal>
                <span className="lp-eyebrow">A PLACE FOR EVERY STEP</span>
                <h2 id="workflow-title">
                  From dock
                  <br />
                  <em>to its right spot.</em>
                </h2>
                <p>
                  A practical rhythm for stock coming in, finding space and moving through your
                  warehouse.
                </p>
                <div className="lp-workflow-diagram" data-step={activeStep} aria-hidden="true">
                  <div className="lp-workflow-line" />
                  {workflow.map((step, index) => (
                    <div
                      key={step.tag}
                      className={'lp-workflow-node ' + (index <= activeStep ? 'is-active' : '')}
                    >
                      <span>
                        <LineIcon name={step.icon} size={24} />
                      </span>
                      <small>{step.tag}</small>
                    </div>
                  ))}
                  <i className="lp-workflow-parcel">
                    <Mark />
                  </i>
                </div>
                <p className="lp-workflow-hint">Scroll through the warehouse flow</p>
              </div>
              <div className="lp-workflow-steps">
                {workflow.map((step, index) => (
                  <article
                    key={step.tag}
                    className={'lp-workflow-step ' + (activeStep === index ? 'is-active' : '')}
                    data-workflow-step={index}
                    data-reveal
                  >
                    <span className="lp-step-tag">
                      <LineIcon name={step.icon} size={19} />
                      {step.tag}
                    </span>
                    <h3>{step.label}</h3>
                    <p>{step.text}</p>
                    <div className="lp-step-detail">
                      <LineIcon name="check" size={17} />
                      {step.detail}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          <section
            className="lp-showcase"
            id="system"
            data-nav-section
            data-nav-key="capabilities"
            aria-labelledby="system-title"
          >
            <div className="lp-container">
              <div className="lp-section-heading" data-reveal>
                <div>
                  <span className="lp-eyebrow">THE WAREHOUSE, IN PERSPECTIVE</span>
                  <h2 id="system-title">
                    See the space.
                    <br />
                    <em>Understand the stock.</em>
                  </h2>
                </div>
                <p>
                  A floor full of boxes becomes a warehouse you can read. Try the illustrative
                  preview below, then explore your own facilities after sign-in.
                </p>
              </div>
              <WarehousePreview />
              <div className="lp-showcase-foot" data-reveal>
                <p>
                  <LineIcon name="layers" size={19} /> One location. Its stock. A clearer picture.
                </p>
                <Link className="lp-text-link" to="/signin?role=supervisor">
                  Sign in to your warehouse
                </Link>
              </div>
            </div>
          </section>

          <section
            className="lp-section lp-container lp-teams"
            id="teams"
            data-nav-section
            data-nav-key="capabilities"
            aria-labelledby="teams-title"
          >
            <div className="lp-section-heading" data-reveal>
              <div>
                <span className="lp-eyebrow">BUILT AROUND YOUR OPERATION</span>
                <h2 id="teams-title">
                  Your facilities.
                  <br />
                  <em>Your way forward.</em>
                </h2>
              </div>
              <p>
                For companies managing their own warehouses, with room to bring more facilities into
                view.
              </p>
            </div>
            <div className="lp-teams-grid">
              {[
                [
                  'Ecommerce teams',
                  'Keep stored products, available capacity and everyday stock movements connected.',
                ],
                [
                  'Retail & distribution',
                  'Give warehouse supervisors and company administrators a common operational picture.',
                ],
                [
                  'Multiple facilities',
                  'Review your company’s warehouses together, then go straight to the floor that needs attention.',
                ],
              ].map(([title, text], index) => (
                <article key={title} data-reveal style={{ '--lp-delay': `${index * 80}ms` }}>
                  <LineIcon name={['box', 'move', 'warehouse'][index]} size={25} />
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </section>

          <section
            className="lp-future-section"
            id="future"
            data-nav-section
            aria-labelledby="future-title"
          >
            <div className="lp-container">
              <div className="lp-section-heading" data-reveal>
                <div>
                  <span className="lp-eyebrow">THE NEXT CHAPTER</span>
                  <h2 id="future-title">
                    More insight.
                    <br />
                    <em>More possibilities.</em>
                  </h2>
                </div>
                <p>
                  We’re building toward a more connected warehouse platform. These features are on
                  the roadmap and are not available in the current workspace.
                </p>
              </div>
              <div className="lp-future-grid">
                <article data-reveal>
                  <span className="lp-planned">PLANNED</span>
                  <div className="lp-simulation-art" aria-hidden="true">
                    <span className="lp-sim-rack" />
                    <span className="lp-sim-rack" />
                    <span className="lp-sim-worker" />
                    <span className="lp-sim-route" />
                  </div>
                  <h3>Test the what-ifs.</h3>
                  <p>
                    Model workers, incoming goods, picking and packing. Compare operational
                    scenarios before making a real-world change.
                  </p>
                  <span className="lp-future-label">WAREHOUSE SIMULATION</span>
                </article>
                <article data-reveal style={{ '--lp-delay': '100ms' }}>
                  <span className="lp-planned">PLANNED</span>
                  <div className="lp-ai-art" aria-hidden="true">
                    <span>Why is this stock waiting?</span>
                    <div>
                      <i />
                      <i />
                      <i />
                    </div>
                  </div>
                  <h3>Turn questions into clarity.</h3>
                  <p>
                    Ask about warehouse activity and allocation decisions, with answers grounded in
                    authorized operational records.
                  </p>
                  <span className="lp-future-label">AI OPERATIONS ASSISTANT</span>
                </article>
              </div>
              <div className="lp-integration-note" id="integrations" data-reveal>
                <LineIcon name="layers" size={21} />
                <p>
                  <strong>Connections that belong in the workflow.</strong> Ecommerce and carrier
                  integrations are also planned. Current warehouse work runs through NEXVAULT’s own
                  application.
                </p>
              </div>
            </div>
          </section>

          <section
            className="lp-section lp-container lp-faq"
            id="faq"
            data-nav-section
            aria-labelledby="faq-title"
          >
            <div data-reveal>
              <span className="lp-eyebrow">A FEW THINGS TO KNOW</span>
              <h2 id="faq-title">
                Good questions.
                <br />
                <em>Clear answers.</em>
              </h2>
              <p>A little context before you make room for a better warehouse workflow.</p>
            </div>
            <div className="lp-faq-list" data-reveal>
              {questions.map(([question, answer], index) => {
                const expanded = openQuestion === index;
                return (
                  <div className="lp-faq-item" data-open={expanded} key={question}>
                    <h3>
                      <button
                        className="lp-faq-question"
                        type="button"
                        id={`lp-faq-question-${index}`}
                        aria-expanded={expanded}
                        aria-controls={`lp-faq-answer-${index}`}
                        onClick={() =>
                          setOpenQuestion((current) => (current === index ? null : index))
                        }
                      >
                        {question}
                        <span aria-hidden="true" />
                      </button>
                    </h3>
                    <div
                      className="lp-faq-answer"
                      id={`lp-faq-answer-${index}`}
                      role="region"
                      aria-labelledby={`lp-faq-question-${index}`}
                      aria-hidden={!expanded}
                      inert={!expanded}
                    >
                      <div className="lp-faq-answer-inner">
                        <p>{answer}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="lp-start lp-container" id="start" aria-labelledby="start-title">
            <div className="lp-start-panel" data-reveal>
              <div className="lp-start-art" aria-hidden="true">
                <Mark />
                <span />
                <span />
              </div>
              <div>
                <span className="lp-eyebrow">A CLEARER VIEW STARTS HERE</span>
                <h2 id="start-title">
                  Make room
                  <br />
                  for <em>better order.</em>
                </h2>
                <p>Bring your company’s warehouses into one workspace.</p>
                <div className="lp-start-actions">
                  <Link className="lp-button lp-button--cream" to="/signup">
                    Create company account
                  </Link>
                  <Link className="lp-start-signin" to="/signin">
                    Already with us? Sign in
                  </Link>
                </div>
              </div>
            </div>
          </section>
        </main>

        <footer className="lp-footer">
          <div className="lp-container">
            <div className="lp-footer-top">
              <div className="lp-footer-brand">
                <a className="lp-brand" href="#top" aria-label="NEXVAULT home">
                  <Mark />
                  <span>
                    NEX<span>VAULT</span>
                  </span>
                </a>
                <p>
                  Warehouse management.
                  <br />A place for everything.
                </p>
              </div>
              <div>
                <span className="lp-footer-title">EXPLORE</span>
                <a href="#capabilities">The product</a>
                <a href="#workflow">How it works</a>
                <a href="#system">Warehouse preview</a>
              </div>
              <div>
                <span className="lp-footer-title">WORKSPACE</span>
                <Link to="/signup">Create company account</Link>
                <Link to="/signin">Company sign in</Link>
                <Link to="/signin?role=supervisor">Supervisor access</Link>
              </div>
              <div>
                <span className="lp-footer-title">GOOD TO KNOW</span>
                <a href="#faq">Questions &amp; answers</a>
                <a href="#future">What’s next</a>
                <button type="button" onClick={() => setOpen(true)}>
                  Choose workspace
                </button>
              </div>
            </div>
            <div className="lp-footer-bottom">
              <span>© {new Date().getFullYear()} NEXVAULT</span>
              <span>Built for the space behind your business.</span>
              <a href="#top">Back to top</a>
            </div>
          </div>
        </footer>
      </div>
      {open && (
        <Modal
          variant="access-dialog"
          title={accessStep === 'root' ? 'How are you signing in?' : 'Choose your workspace role.'}
          eyebrow="NEXVAULT ACCESS"
          subtitle="Choose the workspace you want to enter."
          onClose={() => {
            setOpen(false);
            setAccessStep('root');
          }}
        >
          <div className="am-step">
            {accessStep === 'company' && (
              <div className="am-trail">
                <button className="am-back" onClick={() => setAccessStep('root')}>
                  Back
                </button>
                <span className="am-trail-sep">/</span>
                <span>COMPANY WORKSPACE</span>
              </div>
            )}
            <div className="am-options">
              {accessStep === 'root' ? (
                <>
                  <button className="am-option" onClick={() => setAccessStep('company')}>
                    <span>
                      <span className="am-opt-tag">ORGANIZATION</span>
                      <span className="am-opt-name">Company workspace</span>
                      <span className="am-opt-desc">Company admins and warehouse supervisors.</span>
                    </span>
                  </button>
                  <Link className="am-option" to="/signin?role=platform-admin">
                    <span>
                      <span className="am-opt-tag">INTERNAL</span>
                      <span className="am-opt-name">Platform admin</span>
                      <span className="am-opt-desc">
                        Company approvals and platform operations.
                      </span>
                    </span>
                  </Link>
                </>
              ) : (
                <>
                  <Link className="am-option" to="/signin?role=company-admin">
                    <span>
                      <span className="am-opt-tag">OVERSIGHT</span>
                      <span className="am-opt-name">Company admin</span>
                      <span className="am-opt-desc">
                        Facility oversight and provisioning requests.
                      </span>
                    </span>
                  </Link>
                  <Link
                    className="am-option"
                    to="/signin?role=supervisor"
                    aria-label="Supervisor — warehouse floor"
                  >
                    <span>
                      <span className="am-opt-tag">OPERATIONS</span>
                      <span className="am-opt-name">Supervisor</span>
                      <span className="am-opt-desc">
                        Warehouse floor, allocation and inventory.
                      </span>
                    </span>
                  </Link>
                </>
              )}
            </div>
          </div>
          <div className="am-foot">
            <span>NEW TO NEXVAULT?</span>
            <Link to="/signup">Register your company</Link>
          </div>
        </Modal>
      )}
    </Theme>
  );
}
