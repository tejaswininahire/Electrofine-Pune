import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../components/layout/PublicLayout';
import './ServicesPage.css';

const CATEGORY_LABELS = {
  all: 'All Categories',
  collection: 'Collection & Logistics',
  recycling: 'Recycling & Compliance',
  awareness: 'Awareness & Training',
};

const SERVICES = [
  {
    id: 'collection',
    category: 'collection',
    title: 'Collection & Logistics',
    short:
      'Scheduled doorstep pickups and safe transport to certified recycling facilities across Pune and Maharashtra.',
    audienceNote:
      'Ideal for households, housing societies, offices, and institutions seeking reliable pickup coordination.',
    features: [
      'Doorstep pickup scheduling',
      'GPS-tracked route optimisation',
      'Certified transport chain',
      'Same-week slots available',
    ],
  },
  {
    id: 'recycling',
    category: 'recycling',
    title: 'Recycling & Recovery',
    short:
      'Certified recycling processes for precious metals, industrial plastics, and hazardous battery materials.',
    audienceNote:
      'Supports safe dismantling, material recovery, and responsible processing of plastic and electronic waste.',
    features: [
      'Precious metal extraction',
      'Battery neutralisation',
      'Plastic & glass recovery',
      'Refurbishment pathways',
    ],
  },
  {
    id: 'audit',
    category: 'recycling',
    title: 'E-Waste Audit & Reporting',
    short:
      'End-to-end compliance reporting aligned with E-Waste (Management) Rules, 2022 and EPR obligations.',
    audienceNote:
      'Built for businesses, IT teams, and compliance-focused organizations requiring clear documentation.',
    features: [
      'EPR compliance reports',
      'Chain-of-custody documentation',
      'CO₂ impact certificates',
      'Annual audit summaries',
    ],
  },
  {
    id: 'corporate',
    category: 'collection',
    title: 'Corporate Bulk Collection',
    short:
      'Tailored bulk e-waste collection programs for offices, IT departments, and industrial clients.',
    audienceNote:
      'Designed for offices, commercial campuses, and bulk generators managing large equipment or plastic volumes.',
    features: [
      'Bulk pickup coordination',
      'Asset destruction certificates',
      'Data sanitisation options',
      'Dedicated account manager',
    ],
  },
  {
    id: 'awareness',
    category: 'awareness',
    title: 'Awareness & Training',
    short:
      'Workshops and digital resources to educate employees, schools, and communities on responsible e-waste practices.',
    audienceNote:
      'Helps schools, residential communities, and workplaces build practical recycling habits.',
    features: [
      'On-site workshops',
      'Digital learning modules',
      'School outreach programs',
      'Certification on completion',
    ],
  },
];

const PROCESS_STEPS = [
  {
    step: '01',
    title: 'Choose Your Service',
    description:
      'Explore available plastic and e-waste management services across collection, certified recovery, compliance reporting, and awareness programs.',
    icon: 'search',
  },
  {
    step: '02',
    title: 'Submit Your Request',
    description:
      'Select the appropriate service and provide the required waste category, approximate quantity, pickup address, and contact details.',
    icon: 'form',
  },
  {
    step: '03',
    title: 'Collection Coordination',
    description:
      'Follow the existing collection or service-request workflow as our team confirms your submission and coordinates safe pickup scheduling.',
    icon: 'truck',
  },
  {
    step: '04',
    title: 'Responsible Waste Management',
    description:
      'Support responsible handling, segregation, and certified recycling of collected waste to reduce landfill burden and protect communities.',
    icon: 'recycle',
  },
];

const AUDIENCE_SOLUTIONS = [
  {
    id: 'individual',
    title: 'Individual / Household',
    subtitle: 'Safe disposal for home electronics, batteries, cables, and segregated plastics.',
    intro:
      'Whether you are clearing out old phones, chargers, laptops, or household plastics, these services help you schedule convenient pickups and learn responsible practices.',
    serviceIds: ['collection', 'recycling', 'awareness'],
    icon: 'home',
  },
  {
    id: 'business',
    title: 'Business / Organization',
    subtitle: 'Structured pickups, compliance documentation, and workplace awareness programs.',
    intro:
      'Offices, IT departments, and institutions can pair scheduled bulk pickups with E-Waste (Management) Rules, 2022 reporting and employee training sessions.',
    serviceIds: ['corporate', 'audit', 'awareness'],
    icon: 'building',
  },
  {
    id: 'industrial',
    title: 'Industrial / Bulk Waste',
    subtitle: 'High-volume logistics, industrial plastic & metal recovery, and audit summaries.',
    intro:
      'For large-scale commercial and industrial generators, Electrofine coordinates bulk collection, certified material recovery, and complete chain-of-custody records.',
    serviceIds: ['corporate', 'recycling', 'audit'],
    icon: 'factory',
  },
];

const WHY_ELECTROFINE = [
  {
    title: 'Responsible Waste Management',
    description:
      'Every collection is guided toward authorized handling, hazard neutralisation, and traceable recycling channels instead of unsafe informal dumping.',
    icon: 'shield',
  },
  {
    title: 'Convenient Service Discovery',
    description:
      'Quickly search services, filter by category, estimate your recycling contribution, and locate the right workflow for your waste stream.',
    icon: 'compass',
  },
  {
    title: 'Plastic and E-Waste Solutions',
    description:
      'Dedicated recovery pathways support both electronic components—such as circuit boards, batteries, and cables—and industrial or recyclable plastics.',
    icon: 'recycle',
  },
  {
    title: 'Sustainable Recycling Awareness',
    description:
      'Workshops, school outreach, and digital resources empower individuals and teams to segregate waste accurately at the source.',
    icon: 'book',
  },
  {
    title: 'Support for Individuals and Businesses',
    description:
      'From single doorstep pickups for households to bulk corporate collection and EPR documentation for enterprises, every scale is supported.',
    icon: 'users',
  },
  {
    title: 'Environmentally Responsible Practices',
    description:
      'Aligned with UN Sustainable Development Goals 3, 11, 12, and 13 to promote healthier communities, cleaner cities, and circular resource recovery.',
    icon: 'leaf',
  },
];

const KNOWLEDGE_CARDS = [
  {
    id: 'ewaste-important',
    title: 'Why Is E-Waste Recycling Important?',
    summary:
      'Discarded electronics contain both recoverable materials like copper and precious metals and hazardous substances such as lead or battery electrolytes.',
    details:
      'When e-waste enters regular municipal landfills or informal burning sites, toxic chemicals can leach into soil and groundwater. Certified e-waste recycling isolates hazardous materials safely while recovering valuable metals and plastics for reuse in manufacturing.',
    icon: 'cpu',
  },
  {
    id: 'segregate-plastic',
    title: 'Why Should We Segregate Plastic Waste?',
    summary:
      'Keeping plastic waste separate from wet organic garbage and hazardous items prevents contamination and preserves material quality for recycling.',
    details:
      'Contaminated or mixed waste is far harder to process effectively. Cleanly segregating dry plastic items—such as packaging, casings, and industrial polymers—helps authorized recyclers sort polymer types efficiently and divert plastic away from waterways and open dumps.',
    icon: 'layers',
  },
  {
    id: 'discarded-electronics',
    title: 'What Happens to Discarded Electronics?',
    summary:
      'Collected devices follow a structured chain from safe transport and inspection to refurbishment evaluation, component separation, and material recovery.',
    details:
      'Through Electrofine’s collection and recovery pathways, reusable components are identified for refurbishment where feasible, batteries undergo safe neutralisation, cables and circuit boards are routed for metal extraction, and non-recoverable fractions are handled under environmental compliance norms.',
    icon: 'refresh',
  },
  {
    id: 'reduce-waste',
    title: 'How Can Households Reduce Waste?',
    summary:
      'Simple habits like repairing usable gadgets, avoiding single-use plastics, and storing old electronics separately make a measurable difference at home.',
    details:
      'Before replacing an appliance or device, check if a repair or battery replacement can extend its life. Keep a dedicated dry box for unused chargers, cables, and small electronics, and bundle them together for scheduled doorstep collection rather than tossing them in household bins.',
    icon: 'home',
  },
  {
    id: 'responsible-disposal',
    title: 'Why Is Responsible Waste Disposal Important?',
    summary:
      'Responsible disposal protects sanitation workers, reduces environmental pollution, and supports transparent documentation for communities and businesses.',
    details:
      'Routing plastic and electronic waste through authorized collection channels reduces health risks from improper dismantling and supports India’s E-Waste (Management) Rules, 2022. Every verified pickup strengthens the circular economy and keeps neighborhoods cleaner.',
    icon: 'globe',
  },
];

const DEVICE_CATEGORIES = [
  { id: 'mobile', label: 'Mobile Phones', refWeight: 0.18, icon: 'smartphone' },
  { id: 'laptop', label: 'Laptops', refWeight: 1.8, icon: 'laptop' },
  { id: 'desktop', label: 'Desktop Computers', refWeight: 8.5, icon: 'desktop' },
  { id: 'peripherals', label: 'Keyboards and Mice', refWeight: 0.65, icon: 'keyboard' },
  { id: 'monitor', label: 'Monitors', refWeight: 4.5, icon: 'monitor' },
  { id: 'printer', label: 'Printers', refWeight: 6.5, icon: 'printer' },
  { id: 'tv', label: 'Televisions', refWeight: 12.0, icon: 'tv' },
  { id: 'other', label: 'Other Electronic Equipment', refWeight: 1.5, icon: 'cpu' },
];

const DEVICE_CONDITIONS = ['Working', 'Damaged', 'Not Working'];

const SOCIAL_CHANNELS = [
  {
    id: 'facebook',
    name: 'Facebook',
    ariaLabel: 'Visit Electrofine on Facebook',
    href: 'https://facebook.com/Electrofine.Recycling',
    className: 'svc-social-circle svc-social-facebook',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    ariaLabel: 'Visit Electrofine on Instagram',
    href: 'https://www.instagram.com/electrofine.recycling',
    className: 'svc-social-circle svc-social-instagram',
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    ariaLabel: 'Visit Electrofine on X (Twitter)',
    href: 'https://x.com/E_Recycling_',
    className: 'svc-social-circle svc-social-x',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    ariaLabel: 'Visit Electrofine on YouTube',
    href: 'https://www.youtube.com/@electrofinerecycling',
    className: 'svc-social-circle svc-social-youtube',
  },
];

const FAQ_ITEMS = [
  {
    id: 'faq-types',
    question: 'What types of waste does Electrofine support?',
    answer:
      'Electrofine supports electronic waste (such as laptops, mobile devices, televisions, monitors, batteries, chargers, cables, circuit boards, and household or office appliances) along with industrial and recyclable plastic waste streams routed through certified recycling partners.',
  },
  {
    id: 'faq-plastic',
    question: 'What plastic waste management services are available?',
    answer:
      'Plastic waste recovery is supported within our Recycling & Recovery and Collection & Logistics workflows, including safe transport, plastic and glass recovery alongside e-waste component separation, and corporate bulk coordination where plastics are part of discarded equipment or industrial streams.',
  },
  {
    id: 'faq-ewaste',
    question: 'What electronic waste can be submitted?',
    answer:
      'Individuals and organizations can submit laptops, desktop computers, smartphones, tablets, monitors, TVs, printers, scanners, batteries, power cords, USB cables, circuit boards, and small home or office appliances.',
  },
  {
    id: 'faq-request',
    question: 'How can I request a service?',
    answer:
      'Click the "Request Service" button on any service card or "Get Started" to visit our Contact & Pickup Request page. Signed-in Individual and Business users can submit pickup details—waste type, approximate weight in kg, address, and phone number—directly through the platform.',
  },
  {
    id: 'faq-business',
    question: 'Can businesses explore recycling solutions?',
    answer:
      'Yes. Businesses, IT departments, schools, and industrial clients can use our Corporate Bulk Collection and E-Waste Audit & Reporting services, which include bulk pickup coordination, asset destruction certificates, data sanitisation options, EPR compliance reports, and employee awareness workshops.',
  },
  {
    id: 'faq-process',
    question: 'How does the collection process work?',
    answer:
      'After you choose a service and submit your pickup details, our team reviews your request and coordinates scheduling. Collected items are transported along a certified chain of custody to authorized recycling facilities across Pune and Maharashtra for safe segregation, recovery, and reporting.',
  },
];

function ServiceIcon({ name, size = 22 }) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.9',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
  };

  switch (name) {
    case 'collection':
    case 'truck':
      return (
        <svg {...props}>
          <path d="M3 7h11v9H3z" />
          <path d="M14 10h4l3 3v3h-7z" />
          <circle cx="7.5" cy="18" r="2" />
          <circle cx="17.5" cy="18" r="2" />
        </svg>
      );
    case 'recycling':
    case 'recycle':
    case 'refresh':
      return (
        <svg {...props}>
          <path d="M7 19H4.815a1.83 1.83 0 0 1-1.57-.881 1.785 1.785 0 0 1-.004-1.784L7.196 9.5" />
          <path d="M11 19h8.203a1.83 1.83 0 0 0 1.556-.89 1.784 1.784 0 0 0 0-1.775l-1.226-2.12" />
          <path d="m14 16-3 3 3 3" />
          <path d="M8.293 13.596 7.196 9.5 3.1 10.598" />
          <path d="m9.344 5.811 1.093-1.892A1.83 1.83 0 0 1 11.985 3a1.784 1.784 0 0 1 1.546.888l3.943 6.843" />
          <path d="m13.378 9.633 4.096 1.098 1.097-4.096" />
        </svg>
      );
    case 'audit':
    case 'form':
      return (
        <svg {...props}>
          <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1" />
          <path d="m9 14 2 2 4-4" />
        </svg>
      );
    case 'corporate':
    case 'building':
      return (
        <svg {...props}>
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <path d="M9 7h1" />
          <path d="M14 7h1" />
          <path d="M9 11h1" />
          <path d="M14 11h1" />
          <path d="M9 15h1" />
          <path d="M14 15h1" />
          <path d="M9 21v-3h6v3" />
        </svg>
      );
    case 'awareness':
    case 'book':
      return (
        <svg {...props}>
          <path d="M2 6s3-2 10 0c7-2 10 0 10 0v13s-3-2-10 0c-7-2-10 0-10 0Z" />
          <path d="M12 6v13" />
        </svg>
      );
    case 'search':
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      );
    case 'home':
      return (
        <svg {...props}>
          <path d="m3 10 9-7 9 7" />
          <path d="M5 10v10h14V10" />
          <path d="M10 20v-5h4v5" />
        </svg>
      );
    case 'factory':
      return (
        <svg {...props}>
          <path d="M2 20h20" />
          <path d="M4 20V10l5 3V10l5 3V6h6v14" />
          <path d="M17 10h1" />
          <path d="M17 14h1" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...props}>
          <path d="M12 3 4 7v5c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V7Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case 'compass':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5" />
        </svg>
      );
    case 'users':
      return (
        <svg {...props}>
          <circle cx="9" cy="8" r="3" />
          <path d="M3 19c0-3 2.7-5 6-5s6 2 6 5" />
          <path d="M16 11a2.5 2.5 0 1 0 0-5" />
          <path d="M17.5 14.5c2 .5 3.5 2 3.5 4.5" />
        </svg>
      );
    case 'cpu':
      return (
        <svg {...props}>
          <rect x="6" y="6" width="12" height="12" rx="2" />
          <rect x="9" y="9" width="6" height="6" />
          <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
        </svg>
      );
    case 'layers':
      return (
        <svg {...props}>
          <polygon points="12 3 2 8 12 13 22 8 12 3" />
          <polyline points="2 13 12 18 22 13" />
          <polyline points="2 18 12 23 22 18" />
        </svg>
      );
    case 'globe':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8" />
          <path d="M12 3a13 13 0 0 1 0 18 13 13 0 0 1 0-18Z" />
        </svg>
      );
    case 'smartphone':
      return (
        <svg {...props}>
          <rect x="7" y="2.5" width="10" height="19" rx="2" />
          <path d="M11 18h2" />
        </svg>
      );
    case 'laptop':
      return (
        <svg {...props}>
          <rect x="4" y="4" width="16" height="11" rx="1.5" />
          <path d="M2 19h20" />
        </svg>
      );
    case 'desktop':
      return (
        <svg {...props}>
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <path d="M8 7h8" />
          <path d="M8 11h8" />
          <circle cx="12" cy="16.5" r="1" />
        </svg>
      );
    case 'keyboard':
      return (
        <svg {...props}>
          <rect x="2" y="6" width="20" height="12" rx="2" />
          <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h12" />
        </svg>
      );
    case 'monitor':
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M8 20h8M12 16v4" />
        </svg>
      );
    case 'printer':
      return (
        <svg {...props}>
          <path d="M6 9V3h12v6" />
          <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
          <rect x="6" y="14" width="12" height="7" />
        </svg>
      );
    case 'tv':
      return (
        <svg {...props}>
          <rect x="2" y="6" width="20" height="13" rx="2" />
          <path d="m8 3 4 3 4-3" />
          <path d="M8 21h8" />
        </svg>
      );
    case 'alert':
      return (
        <svg {...props}>
          <path d="m12 3 9 16H3Z" />
          <path d="M12 9v4M12 16h.01" />
        </svg>
      );
    case 'download':
      return (
        <svg {...props}>
          <path d="M12 3v12" />
          <path d="m7 10 5 5 5-5" />
          <path d="M4 19h16" />
        </svg>
      );
    case 'leaf':
    default:
      return (
        <svg {...props}>
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
        </svg>
      );
  }
}

function SocialBrandIcon({ id }) {
  switch (id) {
    case 'facebook':
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5Z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
        </svg>
      );
    case 'x':
      return (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case 'youtube':
    default:
      return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M23.498 6.186a2.999 2.999 0 0 0-2.112-2.122C19.524 3.5 12 3.5 12 3.5s-7.524 0-9.386.564A2.999 2.999 0 0 0 .502 6.186C0 8.06 0 12 0 12s0 3.94.502 5.814a2.999 2.999 0 0 0 2.112 2.122C4.476 20.5 12 20.5 12 20.5s7.524 0 9.386-.564a2.999 2.999 0 0 0 2.112-2.122C24 15.94 24 12 24 12s0-3.94-.502-5.814ZM9.75 15.568V8.432L15.818 12 9.75 15.568Z" />
        </svg>
      );
  }
}

function useInView(threshold = 0.12) {
  const ref = useRef(null);
  const [isVisible, setIsVisible] = useState(() => {
    if (typeof window === 'undefined') return true;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return Boolean(reduced) || !('IntersectionObserver' in window);
  });

  useEffect(() => {
    if (isVisible || !ref.current) return undefined;
    const el = ref.current;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsVisible(true);
            observer.unobserve(el);
            break;
          }
        }
      },
      { threshold, rootMargin: '0px 0px -36px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible, threshold]);

  return [ref, isVisible];
}

function useAnimatedCounter(target, triggerKey) {
  const [animatedValue, setAnimatedValue] = useState(0);

  const validTarget =
    target !== null && target !== undefined && Number.isFinite(target) ? target : 0;
  const prefersReduced =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const shouldAnimate = validTarget > 0 && !prefersReduced;

  useEffect(() => {
    if (!shouldAnimate) return undefined;

    let frameId = null;
    const duration = 650;
    const startTime = performance.now();

    const tick = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedValue(validTarget * eased);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        setAnimatedValue(validTarget);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => {
      if (frameId !== null) cancelAnimationFrame(frameId);
    };
  }, [shouldAnimate, validTarget, triggerKey]);

  return shouldAnimate ? animatedValue : validTarget;
}

function formatWeightKg(value) {
  if (!Number.isFinite(value)) return '0.00';
  return value.toFixed(2);
}

function formatCount(value) {
  if (!Number.isFinite(value)) return '0';
  return String(Math.round(value));
}

export function ServicesPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [selectedService, setSelectedService] = useState(null);

  // E-Waste Assessment & Recycling Estimator state
  const [assessmentItems, setAssessmentItems] = useState([]);
  const [assessmentErrors, setAssessmentErrors] = useState([]);
  const [assessmentBanner, setAssessmentBanner] = useState('');
  const [assessmentTick, setAssessmentTick] = useState(0);
  const nextRowIdRef = useRef(1);

  // Solution finder state
  const [audienceId, setAudienceId] = useState('individual');

  // Knowledge corner expanded state
  const [expandedKnowledge, setExpandedKnowledge] = useState({});

  // FAQ accordion state
  const [openFaqId, setOpenFaqId] = useState(FAQ_ITEMS[0].id);

  // Scroll reveal refs
  const [catalogRef, catalogVisible] = useInView();
  const [estimatorRef, estimatorVisible] = useInView();
  const [processRef, processVisible] = useInView();
  const [finderRef, finderVisible] = useInView();
  const [whyRef, whyVisible] = useInView();
  const [knowledgeRef, knowledgeVisible] = useInView();
  const [faqRef, faqVisible] = useInView();
  const [ctaRef, ctaVisible] = useInView();
  const [brandRef, brandVisible] = useInView();

  const faqHeadingId = useId();

  const assessmentSummary = useMemo(() => {
    let totalDevices = 0;
    let totalWeight = 0;
    let workingCount = 0;
    let damagedCount = 0;
    let notWorkingCount = 0;
    const byCategory = new Map();

    for (const item of assessmentItems) {
      const qty = Number(item.quantity);
      const unitWt = Number(item.unitWeight);
      const validQty = Number.isFinite(qty) && qty > 0 && Number.isInteger(qty);
      const validWt = Number.isFinite(unitWt) && unitWt > 0;
      if (!validQty || !validWt) continue;

      const rowWeight = qty * unitWt;
      totalDevices += qty;
      totalWeight += rowWeight;

      if (item.condition === 'Working') workingCount += qty;
      else if (item.condition === 'Damaged') damagedCount += qty;
      else notWorkingCount += qty;

      const displayName =
        item.categoryId === 'other' && item.customName.trim()
          ? item.customName.trim()
          : item.label;
      const prev = byCategory.get(displayName) || { name: displayName, count: 0, weight: 0 };
      prev.count += qty;
      prev.weight += rowWeight;
      byCategory.set(displayName, prev);
    }

    return {
      totalDevices,
      totalWeight: Math.round(totalWeight * 100) / 100,
      workingCount,
      damagedCount,
      notWorkingCount,
      breakdown: Array.from(byCategory.values()),
    };
  }, [assessmentItems]);

  const animatedDevices = useAnimatedCounter(assessmentSummary.totalDevices, assessmentTick);
  const animatedWeight = useAnimatedCounter(assessmentSummary.totalWeight, assessmentTick);
  const animatedWorking = useAnimatedCounter(assessmentSummary.workingCount, assessmentTick);
  const animatedDamaged = useAnimatedCounter(assessmentSummary.damagedCount, assessmentTick);
  const animatedNotWorking = useAnimatedCounter(assessmentSummary.notWorkingCount, assessmentTick);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SERVICES.filter((svc) => {
      if (category !== 'all' && svc.category !== category) return false;
      if (!q) return true;
      return (
        svc.title.toLowerCase().includes(q) ||
        svc.short.toLowerCase().includes(q) ||
        svc.features.some((f) => f.toLowerCase().includes(q))
      );
    });
  }, [search, category]);

  const activeAudience = useMemo(
    () => AUDIENCE_SOLUTIONS.find((item) => item.id === audienceId) || AUDIENCE_SOLUTIONS[0],
    [audienceId]
  );

  const recommendedServices = useMemo(
    () =>
      activeAudience.serviceIds
        .map((id) => SERVICES.find((svc) => svc.id === id))
        .filter(Boolean),
    [activeAudience]
  );

  useEffect(() => {
    if (!selectedService) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setSelectedService(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedService]);

  function handleScrollToServices() {
    const target = document.getElementById('services-catalog');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function handleAddDevice(cat) {
    const rowId = nextRowIdRef.current++;
    setAssessmentItems((prev) => [
      ...prev,
      {
        rowId,
        categoryId: cat.id,
        label: cat.label,
        refWeight: cat.refWeight,
        quantity: '1',
        unitWeight: String(cat.refWeight),
        condition: 'Not Working',
        isCustomWeight: false,
        customName: '',
      },
    ]);
    setAssessmentErrors([]);
    setAssessmentBanner('');
  }

  function handleUpdateDevice(rowId, patch) {
    setAssessmentItems((prev) =>
      prev.map((item) => (item.rowId === rowId ? { ...item, ...patch } : item))
    );
    if (assessmentErrors.length > 0) setAssessmentErrors([]);
    if (assessmentBanner) setAssessmentBanner('');
  }

  function handleRemoveDevice(rowId) {
    setAssessmentItems((prev) => prev.filter((item) => item.rowId !== rowId));
    setAssessmentErrors([]);
    setAssessmentBanner('');
  }

  function validateAssessmentRows() {
    if (assessmentItems.length === 0) {
      return ['Please select at least one electronic device category to calculate an assessment.'];
    }
    const errors = [];
    assessmentItems.forEach((item, index) => {
      const name =
        item.categoryId === 'other' && item.customName.trim()
          ? item.customName.trim()
          : item.label;
      const prefix = `${name} (entry #${index + 1})`;
      const qtyRaw = String(item.quantity).trim();
      const qty = Number(qtyRaw);
      if (!qtyRaw || Number.isNaN(qty)) {
        errors.push(`${prefix}: Please enter a valid device quantity.`);
      } else if (qty <= 0) {
        errors.push(`${prefix}: Device quantity must be greater than 0.`);
      } else if (!Number.isInteger(qty)) {
        errors.push(`${prefix}: Device quantity must be a whole number.`);
      } else if (qty > 100000) {
        errors.push(`${prefix}: Device quantity must not exceed 100,000.`);
      }

      const wtRaw = String(item.unitWeight).trim();
      const wt = Number(wtRaw);
      if (!wtRaw || Number.isNaN(wt)) {
        errors.push(`${prefix}: Please enter a weight per device in kg.`);
      } else if (wt <= 0) {
        errors.push(`${prefix}: Weight per device must be greater than 0 kg.`);
      } else if (wt > 10000) {
        errors.push(`${prefix}: Weight per device must not exceed 10,000 kg.`);
      }
    });
    return errors;
  }

  function handleCalculateAssessment(e) {
    e.preventDefault();
    const errors = validateAssessmentRows();
    if (errors.length > 0) {
      setAssessmentErrors(errors);
      setAssessmentBanner('');
      return;
    }
    setAssessmentErrors([]);
    setAssessmentTick((t) => t + 1);
    setAssessmentBanner(
      `Assessment calculated: ${assessmentSummary.totalDevices} electronic device${
        assessmentSummary.totalDevices === 1 ? '' : 's'
      } totaling ${formatWeightKg(assessmentSummary.totalWeight)} kg prepared for responsible recycling.`
    );
  }

  function handleDownloadSummary() {
    const errors = validateAssessmentRows();
    if (errors.length > 0) {
      setAssessmentErrors(errors);
      setAssessmentBanner('');
      return;
    }
    setAssessmentErrors([]);

    const lines = [
      'ELECTROFINE - E-WASTE ASSESSMENT & RECYCLING SUMMARY',
      '======================================================',
      `Generated On: ${new Date().toLocaleString()}`,
      '',
      'SUMMARY TOTALS',
      `--------------`,
      `Total Electronic Devices : ${assessmentSummary.totalDevices}`,
      `Estimated Total Weight   : ${formatWeightKg(assessmentSummary.totalWeight)} kg`,
      `Working Devices          : ${assessmentSummary.workingCount}`,
      `Damaged Devices          : ${assessmentSummary.damagedCount}`,
      `Not Working Devices      : ${assessmentSummary.notWorkingCount}`,
      '',
      'ITEMIZED EQUIPMENT LIST',
      '-----------------------',
      ...assessmentItems.map((item, idx) => {
        const name =
          item.categoryId === 'other' && item.customName.trim()
            ? `${item.label} (${item.customName.trim()})`
            : item.label;
        const qty = Number(item.quantity);
        const unitWt = Number(item.unitWeight);
        const subtotal = qty * unitWt;
        const weightBasis = item.isCustomWeight
          ? 'Measured / User-entered'
          : 'Indicative reference estimate';
        return `${idx + 1}. ${name} | Condition: ${item.condition} | Qty: ${qty} | Unit Weight: ${formatWeightKg(unitWt)} kg (${weightBasis}) | Subtotal: ${formatWeightKg(subtotal)} kg`;
      }),
      '',
      'NOTES & SAFETY GUIDANCE',
      '-----------------------',
      'Mass-based reporting helps quantify electronic equipment for responsible handover under CPCB E-Waste (Management) Rules and Global E-waste Monitor principles.',
      'Reference weights are indicative estimates only (not official standards); actual measured weights are recommended where available.',
      'Guidance: Responsible e-waste management begins with understanding the quantity and condition of discarded electronic equipment. Separate reusable devices from damaged equipment and hand over e-waste through appropriate authorized channels.',
      'Safety Reminder: Do not dismantle electronic devices or batteries at home. Keep items intact until authorized collection.',
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'electrofine-ewaste-assessment-summary.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setAssessmentBanner('Assessment summary downloaded as electrofine-ewaste-assessment-summary.txt.');
  }

  function handleResetAssessment() {
    setAssessmentItems([]);
    setAssessmentErrors([]);
    setAssessmentBanner('');
  }

  function toggleKnowledge(id) {
    setExpandedKnowledge((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  }

  function handleFaqToggle(id) {
    setOpenFaqId((prev) => (prev === id ? null : id));
  }

  return (
    <PublicLayout>
      <div className="svc-page">
        {/* 3. HERO SECTION */}
        <section className="svc-hero-wrap" aria-labelledby="svc-hero-heading">
          <div className="svc-hero-pattern" aria-hidden="true" />
          <div className="svc-hero-float svc-hero-float-1" aria-hidden="true">
            <ServiceIcon name="recycle" size={64} />
          </div>
          <div className="svc-hero-float svc-hero-float-2" aria-hidden="true">
            <ServiceIcon name="leaf" size={58} />
          </div>
          <div className="svc-hero-float svc-hero-float-3" aria-hidden="true">
            <ServiceIcon name="globe" size={44} />
          </div>

          <div className="svc-container">
            <div className="svc-hero-grid">
              <div>
                <span className="svc-kicker">Plastic &amp; E-Waste Recycling Management</span>
                <h1 id="svc-hero-heading" className="svc-hero-title">
                  Our Services,{' '}
                  <span className="svc-hero-title-accent">Building a Greener Tomorrow.</span>
                </h1>
                <p className="svc-hero-desc svc-justify">
                  Discover smarter solutions for responsible plastic and electronic waste
                  management. From convenient collection to responsible recycling, Electrofine helps
                  individuals and businesses contribute towards a cleaner environment.
                </p>
                <p className="svc-hero-sdg-copy svc-justify">
                  Rooted in sustainability, our e-waste management services are designed to protect
                  both people and the planet. By supporting SDG 3 (Good Health &amp; Well-Being),
                  SDG 11 (Sustainable Cities &amp; Communities), SDG 12 (Responsible Consumption
                  &amp; Production), and SDG 13 (Climate Action), we transform electronic waste into
                  an opportunity for environmental restoration and sustainable growth.
                </p>
                <div className="svc-hero-actions">
                  <button
                    type="button"
                    className="svc-btn svc-btn-primary"
                    onClick={handleScrollToServices}
                  >
                    Explore Our Services
                  </button>
                  <Link to="/contact" className="svc-btn svc-btn-secondary">
                    Get Started
                  </Link>
                </div>
              </div>

              <div className="svc-hero-visual-card">
                <div className="svc-hero-img-frame">
                  <img src="/assets/sdg.png" alt="UN Sustainable Development Goals" />
                </div>
                <div className="svc-sdg-pills" aria-label="Supported Sustainable Development Goals">
                  <span className="svc-sdg-pill">SDG 3 · Health</span>
                  <span className="svc-sdg-pill">SDG 11 · Cities</span>
                  <span className="svc-sdg-pill">SDG 12 · Consumption</span>
                  <span className="svc-sdg-pill">SDG 13 · Climate</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4 & 5. SERVICE SEARCH, CATEGORY FILTER & PREMIUM SERVICE CARDS */}
        <section
          id="services-catalog"
          ref={catalogRef}
          className={`svc-section svc-reveal ${catalogVisible ? 'is-visible' : ''}`}
          aria-labelledby="servicesHeading"
        >
          <div className="svc-container">
            <div className="svc-section-head">
              <span className="svc-kicker">Service Directory</span>
              <h2 id="servicesHeading" className="svc-section-title">
                What We Offer
              </h2>
              <p className="svc-section-subtitle svc-justify">
                Core service offerings — search by keyword or filter by category to find the
                collection, recovery, compliance, or awareness solution that matches your needs.
              </p>
            </div>

            <div className="svc-discovery-bar">
              <div className="svc-controls-row">
                <div className="svc-search-wrap">
                  <span className="svc-search-icon" aria-hidden="true">
                    <ServiceIcon name="search" size={18} />
                  </span>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search services, compliance, recovery, pickup..."
                    aria-label="Search services"
                    className="svc-search-input"
                  />
                  {search && (
                    <button
                      type="button"
                      className="svc-search-clear"
                      onClick={() => setSearch('')}
                      aria-label="Clear search"
                      title="Clear search"
                    >
                      ×
                    </button>
                  )}
                </div>

                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  aria-label="Filter services by category"
                  className="svc-filter-select"
                >
                  <option value="all">All Categories</option>
                  <option value="collection">Collection &amp; Logistics</option>
                  <option value="recycling">Recycling &amp; Compliance</option>
                  <option value="awareness">Awareness &amp; Training</option>
                </select>
              </div>

              <div className="svc-filter-meta-row">
                <div className="svc-chip-row" role="group" aria-label="Quick category filter">
                  {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`svc-chip ${category === key ? 'active' : ''}`}
                      onClick={() => setCategory(key)}
                      aria-pressed={category === key}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="svc-result-count" aria-live="polite">
                  Showing {filtered.length} of {SERVICES.length} services
                </span>
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="svc-empty-state" role="status">
                <div className="svc-empty-icon">
                  <ServiceIcon name="search" size={26} />
                </div>
                <h3>No services found</h3>
                <p>
                  Try a different search term or reset your category filter to view all Electrofine
                  services.
                </p>
                <button
                  type="button"
                  className="svc-btn svc-btn-primary svc-btn-sm"
                  onClick={() => {
                    setSearch('');
                    setCategory('all');
                  }}
                >
                  Reset Search &amp; Filters
                </button>
              </div>
            ) : (
              <div className="svc-cards-grid">
                {filtered.map((svc, idx) => (
                  <article
                    key={svc.id}
                    className="svc-card"
                    style={{ animationDelay: `${idx * 70}ms` }}
                  >
                    <div className="svc-card-top">
                      <span className="svc-card-icon">
                        <ServiceIcon name={svc.id} size={23} />
                      </span>
                      <span className="svc-card-badge">{CATEGORY_LABELS[svc.category]}</span>
                    </div>

                    <h3 className="svc-card-title">{svc.title}</h3>
                    <p className="svc-card-desc svc-justify">{svc.short}</p>

                    <ul className="svc-card-highlights">
                      {svc.features.map((feat) => (
                        <li key={feat}>
                          <svg
                            className="svc-check-icon"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.4"
                            aria-hidden="true"
                          >
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="svc-card-actions">
                      <button
                        type="button"
                        className="svc-btn svc-btn-ghost svc-btn-sm"
                        onClick={() => setSelectedService(svc)}
                      >
                        Explore Service
                      </button>
                      <Link to="/contact" className="svc-btn svc-btn-primary svc-btn-sm">
                        Request Service
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 6. E-WASTE ASSESSMENT & RECYCLING ESTIMATOR */}
        <section
          id="ewaste-estimator"
          ref={estimatorRef}
          className={`svc-section-band svc-reveal ${estimatorVisible ? 'is-visible' : ''}`}
          aria-labelledby="estimator-heading"
        >
          <div className="svc-container">
            <div className="svc-section-head center">
              <span className="svc-kicker">Mass-Based Assessment Tool</span>
              <h2 id="estimator-heading" className="svc-section-title">
                E-Waste Assessment &amp; Recycling Estimator
              </h2>
              <p className="svc-section-subtitle svc-justify">
                Understand your electronic waste generation. Estimate the quantity of discarded
                electronic equipment and take a step towards responsible recycling.
              </p>
            </div>

            <div className="svc-est-shell">
              {/* Step 1: Device Category Selection */}
              <div className="svc-est-panel">
                <div className="svc-est-step-head">
                  <h3 className="svc-est-step-title">
                    1. Select Electronic Device Categories to Add
                  </h3>
                  <span className="svc-est-step-hint">
                    Click any category below to add an item entry (indicative weights are optional
                    estimates)
                  </span>
                </div>

                <div className="svc-device-grid" role="group" aria-label="Electronic device categories">
                  {DEVICE_CATEGORIES.map((cat) => {
                    const existingCount = assessmentItems.filter(
                      (item) => item.categoryId === cat.id
                    ).length;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        className={`svc-device-btn ${existingCount > 0 ? 'selected' : ''}`}
                        onClick={() => handleAddDevice(cat)}
                      >
                        <span className="svc-device-btn-icon">
                          <ServiceIcon name={cat.icon} size={20} />
                        </span>
                        <span className="svc-device-btn-body">
                          <span className="svc-device-btn-name">{cat.label}</span>
                          <span className="svc-device-btn-ref">
                            Indicative ~{cat.refWeight} kg/unit
                          </span>
                          <span className="svc-device-btn-tag">
                            {existingCount > 0 ? `${existingCount} added · + Add more` : '+ Add'}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2 & 4: Quantity/Weight Inputs + Results Dashboard */}
              <div className="svc-est-main-grid">
                <form
                  className="svc-est-panel"
                  onSubmit={handleCalculateAssessment}
                  noValidate
                  aria-label="E-Waste Assessment Entries"
                >
                  <div className="svc-est-step-head">
                    <h3 className="svc-est-step-title">
                      2. Enter Quantities, Measured Weights &amp; Condition
                    </h3>
                    <span className="svc-est-step-hint">
                      Actual measured weights are preferred over indicative estimates
                    </span>
                  </div>

                  {assessmentItems.length === 0 ? (
                    <div className="svc-est-empty">
                      <ServiceIcon name="laptop" size={30} />
                      <p>
                        No device categories added yet. Select one or more electronic devices above
                        to start building your assessment.
                      </p>
                    </div>
                  ) : (
                    <div className="svc-est-rows">
                      {assessmentItems.map((item, idx) => {
                        const qtyNum = Number(item.quantity);
                        const wtNum = Number(item.unitWeight);
                        const rowSubtotal =
                          Number.isFinite(qtyNum) &&
                          qtyNum > 0 &&
                          Number.isFinite(wtNum) &&
                          wtNum > 0
                            ? qtyNum * wtNum
                            : 0;
                        const qtyId = `est-qty-${item.rowId}`;
                        const wtId = `est-wt-${item.rowId}`;
                        const condId = `est-cond-${item.rowId}`;
                        const customId = `est-custom-${item.rowId}`;

                        return (
                          <div key={item.rowId} className="svc-est-row">
                            <div className="svc-est-row-top">
                              <div className="svc-est-row-title">
                                <span className="svc-device-btn-icon" style={{ width: 34, height: 34 }}>
                                  <ServiceIcon
                                    name={
                                      DEVICE_CATEGORIES.find((c) => c.id === item.categoryId)?.icon ||
                                      'cpu'
                                    }
                                    size={17}
                                  />
                                </span>
                                <strong>
                                  {idx + 1}. {item.label}
                                </strong>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span className="svc-est-row-subtotal">
                                  Subtotal: {formatWeightKg(rowSubtotal)} kg
                                </span>
                                <button
                                  type="button"
                                  className="svc-est-remove-btn"
                                  onClick={() => handleRemoveDevice(item.rowId)}
                                  aria-label={`Remove ${item.label} entry ${idx + 1}`}
                                >
                                  Remove
                                </button>
                              </div>
                            </div>

                            {item.categoryId === 'other' && (
                              <div className="svc-est-field">
                                <label htmlFor={customId}>
                                  Equipment Description (optional)
                                </label>
                                <input
                                  id={customId}
                                  type="text"
                                  maxLength={80}
                                  value={item.customName}
                                  onChange={(e) =>
                                    handleUpdateDevice(item.rowId, { customName: e.target.value })
                                  }
                                  placeholder="e.g., Network Router, UPS, Scanner"
                                  className="svc-est-input"
                                />
                              </div>
                            )}

                            <div className="svc-est-fields">
                              <div className="svc-est-field">
                                <label htmlFor={qtyId}>Quantity (units)</label>
                                <input
                                  id={qtyId}
                                  type="number"
                                  min="1"
                                  step="1"
                                  value={item.quantity}
                                  onChange={(e) =>
                                    handleUpdateDevice(item.rowId, { quantity: e.target.value })
                                  }
                                  className="svc-est-input"
                                />
                              </div>

                              <div className="svc-est-field">
                                <label htmlFor={wtId}>Weight per Device (kg)</label>
                                <input
                                  id={wtId}
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  value={item.unitWeight}
                                  onChange={(e) =>
                                    handleUpdateDevice(item.rowId, {
                                      unitWeight: e.target.value,
                                      isCustomWeight: true,
                                    })
                                  }
                                  className="svc-est-input"
                                />
                                <div className="svc-est-weight-note">
                                  <span>
                                    {item.isCustomWeight
                                      ? 'Custom / measured weight'
                                      : `Indicative estimate (~${item.refWeight} kg)`}
                                  </span>
                                  {item.isCustomWeight && (
                                    <button
                                      type="button"
                                      className="svc-est-ref-btn"
                                      onClick={() =>
                                        handleUpdateDevice(item.rowId, {
                                          unitWeight: String(item.refWeight),
                                          isCustomWeight: false,
                                        })
                                      }
                                    >
                                      Use indicative
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="svc-est-field">
                                <label htmlFor={condId}>Device Condition</label>
                                <select
                                  id={condId}
                                  value={item.condition}
                                  onChange={(e) =>
                                    handleUpdateDevice(item.rowId, { condition: e.target.value })
                                  }
                                  className="svc-est-select"
                                >
                                  {DEVICE_CONDITIONS.map((cond) => (
                                    <option key={cond} value={cond}>
                                      {cond}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {assessmentErrors.length > 0 && (
                    <div className="svc-est-error-list" role="alert">
                      Please review the following input issues:
                      <ul>
                        {assessmentErrors.map((err) => (
                          <li key={err}>{err}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {assessmentBanner && (
                    <div className="svc-est-status-banner" role="status">
                      {assessmentBanner}
                    </div>
                  )}

                  <div className="svc-est-actions">
                    <button type="submit" className="svc-btn svc-btn-primary svc-btn-sm">
                      Calculate Assessment
                    </button>
                    <button
                      type="button"
                      className="svc-btn svc-btn-ghost svc-btn-sm"
                      onClick={handleDownloadSummary}
                    >
                      <ServiceIcon name="download" size={16} />
                      <span>Download Assessment Summary</span>
                    </button>
                    <button
                      type="button"
                      className="svc-btn svc-btn-secondary svc-btn-sm"
                      onClick={handleResetAssessment}
                    >
                      Reset Assessment
                    </button>
                    <Link to="/contact" className="svc-btn svc-btn-primary svc-btn-sm">
                      Request Recycling Service
                    </Link>
                  </div>
                </form>

                {/* Results Dashboard */}
                <aside className="svc-est-dashboard" aria-live="polite" aria-label="Assessment results dashboard">
                  <div className="svc-est-dash-head">
                    <h3>Assessment Results Dashboard</h3>
                    <span className="svc-est-dash-badge">Mass-Based Tracking</span>
                  </div>

                  <div className="svc-est-kpi-grid">
                    <div className="svc-est-kpi">
                      <span className="svc-est-kpi-label">Total Electronic Devices</span>
                      <div className="svc-est-kpi-value" data-testid="est-total-devices">
                        {formatCount(animatedDevices)}
                      </div>
                    </div>
                    <div className="svc-est-kpi">
                      <span className="svc-est-kpi-label">Estimated Total Weight</span>
                      <div className="svc-est-kpi-value" data-testid="est-total-weight">
                        {formatWeightKg(animatedWeight)} kg
                      </div>
                    </div>
                  </div>

                  <div className="svc-est-cond-grid">
                    {[
                      {
                        label: 'Working',
                        count: assessmentSummary.workingCount,
                        animated: animatedWorking,
                        barClass: 'svc-est-bar-working',
                        testId: 'est-working-count',
                      },
                      {
                        label: 'Damaged',
                        count: assessmentSummary.damagedCount,
                        animated: animatedDamaged,
                        barClass: 'svc-est-bar-damaged',
                        testId: 'est-damaged-count',
                      },
                      {
                        label: 'Not Working',
                        count: assessmentSummary.notWorkingCount,
                        animated: animatedNotWorking,
                        barClass: 'svc-est-bar-notworking',
                        testId: 'est-notworking-count',
                      },
                    ].map((cond) => {
                      const pct =
                        assessmentSummary.totalDevices > 0
                          ? Math.round((cond.count / assessmentSummary.totalDevices) * 100)
                          : 0;
                      return (
                        <div key={cond.label} className="svc-est-cond-card">
                          <div className="svc-est-cond-top">
                            <span>{cond.label}</span>
                            <strong data-testid={cond.testId}>{formatCount(cond.animated)}</strong>
                          </div>
                          <div className="svc-est-bar-track" aria-hidden="true">
                            <div
                              className={`svc-est-bar-fill ${cond.barClass}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="svc-est-breakdown">
                    <h4>Weight Share by Equipment Category</h4>
                    {assessmentSummary.breakdown.length === 0 ? (
                      <p style={{ margin: 0, fontSize: '0.84rem', opacity: 0.88 }}>
                        Add devices to view category-wise mass distribution aligned with
                        mass-based reporting principles.
                      </p>
                    ) : (
                      <div className="svc-est-breakdown-list">
                        {assessmentSummary.breakdown.map((cat) => {
                          const sharePct =
                            assessmentSummary.totalWeight > 0
                              ? Math.round((cat.weight / assessmentSummary.totalWeight) * 100)
                              : 0;
                          return (
                            <div key={cat.name} className="svc-est-breakdown-row">
                              <div className="svc-est-breakdown-meta">
                                <span>
                                  {cat.name} ({cat.count})
                                </span>
                                <strong>
                                  {formatWeightKg(cat.weight)} kg ({sharePct}%)
                                </strong>
                              </div>
                              <div className="svc-est-bar-track" aria-hidden="true">
                                <div
                                  className="svc-est-bar-fill svc-est-bar-working"
                                  style={{ width: `${sharePct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </aside>
              </div>

              {/* User Guidance & Safety Reminder */}
              <div className="svc-est-guidance-grid">
                <div className="svc-est-guidance-card">
                  <h4>
                    <ServiceIcon name="leaf" size={18} />
                    <span>Assessment Guidance</span>
                  </h4>
                  <p className="svc-justify">
                    Responsible e-waste management begins with understanding the quantity and
                    condition of discarded electronic equipment. Separate reusable devices from
                    damaged equipment and hand over e-waste through appropriate authorized channels.
                    Indicative weights shown are general product estimates—not official CPCB
                    prescribed weights—so enter actual measured weights when available.
                  </p>
                </div>

                <div className="svc-est-guidance-card safety">
                  <h4>
                    <ServiceIcon name="alert" size={18} />
                    <span>Safety Reminder</span>
                  </h4>
                  <p className="svc-justify">
                    Do not dismantle, crush, burn, or open electronic devices, display panels, or
                    batteries at home. Damaged components and batteries can leak hazardous
                    substances or pose fire and injury risks—keep equipment intact until authorized
                    collection.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 7. HOW OUR SERVICES WORK */}
        <section
          ref={processRef}
          className={`svc-section svc-reveal ${processVisible ? 'is-visible' : ''}`}
          aria-labelledby="how-it-works-heading"
        >
          <div className="svc-container">
            <div className="svc-section-head center">
              <span className="svc-kicker">Simple 4-Step Workflow</span>
              <h2 id="how-it-works-heading" className="svc-section-title">
                How Our Services Work
              </h2>
              <p className="svc-section-subtitle svc-justify">
                From exploring the right service to coordinating doorstep collection and certified
                recovery, every step is structured for clarity and accountability.
              </p>
            </div>

            <div className={`svc-process-wrap ${processVisible ? 'is-visible' : ''}`}>
              <span className="svc-process-line" aria-hidden="true" />
              <div className="svc-process-grid">
                {PROCESS_STEPS.map((item) => (
                  <article key={item.step} className="svc-step-card">
                    <div className="svc-step-header">
                      <span className="svc-step-num">Step {item.step}</span>
                      <span className="svc-step-icon">
                        <ServiceIcon name={item.icon} size={20} />
                      </span>
                    </div>
                    <h3>{item.title}</h3>
                    <p className="svc-justify">{item.description}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 8. FIND YOUR RECYCLING SOLUTION */}
        <section
          ref={finderRef}
          className={`svc-section-band svc-reveal ${finderVisible ? 'is-visible' : ''}`}
          aria-labelledby="solution-finder-heading"
        >
          <div className="svc-container">
            <div className="svc-section-head center">
              <span className="svc-kicker">Tailored Recommendations</span>
              <h2 id="solution-finder-heading" className="svc-section-title">
                Find Your Recycling Solution
              </h2>
              <p className="svc-section-subtitle svc-justify">
                Select the category that best describes you to view the existing Electrofine
                services suited to your waste volume and collection goals.
              </p>
            </div>

            <div className="svc-audience-grid" role="tablist" aria-label="Visitor category">
              {AUDIENCE_SOLUTIONS.map((aud) => {
                const isSelected = aud.id === audienceId;
                return (
                  <button
                    key={aud.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`svc-audience-btn ${isSelected ? 'active' : ''}`}
                    onClick={() => setAudienceId(aud.id)}
                  >
                    <span className="svc-audience-icon">
                      <ServiceIcon name={aud.icon} size={22} />
                    </span>
                    <span>
                      <span className="svc-audience-title">{aud.title}</span>
                      <span className="svc-audience-sub">{aud.subtitle}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div key={activeAudience.id} className="svc-solution-panel" role="tabpanel">
              <div className="svc-solution-intro">
                <h3>Recommended for {activeAudience.title}</h3>
                <p className="svc-justify">{activeAudience.intro}</p>
              </div>

              <div className="svc-solution-list">
                {recommendedServices.map((svc) => (
                  <article key={svc.id} className="svc-solution-item">
                    <h4>{svc.title}</h4>
                    <p className="svc-justify">{svc.short}</p>
                    <div className="svc-solution-actions">
                      <button
                        type="button"
                        className="svc-btn svc-btn-ghost svc-btn-sm"
                        onClick={() => setSelectedService(svc)}
                      >
                        Explore Service
                      </button>
                      <Link to="/contact" className="svc-btn svc-btn-primary svc-btn-sm">
                        Request Service
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 9. WHY CHOOSE ELECTROFINE? */}
        <section
          ref={whyRef}
          className={`svc-section svc-reveal ${whyVisible ? 'is-visible' : ''}`}
          aria-labelledby="why-electrofine-heading"
        >
          <div className="svc-container">
            <div className="svc-section-head center">
              <span className="svc-kicker">Platform Value</span>
              <h2 id="why-electrofine-heading" className="svc-section-title">
                Why Choose Electrofine?
              </h2>
              <p className="svc-section-subtitle svc-justify">
                Designed to make responsible plastic and electronic waste recycling approachable,
                transparent, and dependable for every contributor.
              </p>
            </div>

            <div className="svc-why-grid">
              {WHY_ELECTROFINE.map((point) => (
                <article key={point.title} className="svc-why-card">
                  <span className="svc-why-icon">
                    <ServiceIcon name={point.icon} size={22} />
                  </span>
                  <h3>{point.title}</h3>
                  <p className="svc-justify">{point.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 10. RECYCLING KNOWLEDGE CORNER */}
        <section
          ref={knowledgeRef}
          className={`svc-section-band svc-reveal ${knowledgeVisible ? 'is-visible' : ''}`}
          aria-labelledby="knowledge-corner-heading"
        >
          <div className="svc-container">
            <div className="svc-section-head center">
              <span className="svc-kicker">Educational Guides</span>
              <h2 id="knowledge-corner-heading" className="svc-section-title">
                Recycling Knowledge Corner
              </h2>
              <p className="svc-section-subtitle svc-justify">
                Learn why proper e-waste handling and plastic segregation matter, and discover
                practical habits that support cleaner cities and circular resource use.
              </p>
            </div>

            <div className="svc-knowledge-grid">
              {KNOWLEDGE_CARDS.map((card) => {
                const isExpanded = Boolean(expandedKnowledge[card.id]);
                const panelId = `knowledge-panel-${card.id}`;
                return (
                  <article key={card.id} className="svc-knowledge-card">
                    <span className="svc-knowledge-icon">
                      <ServiceIcon name={card.icon} size={22} />
                    </span>
                    <h3>{card.title}</h3>
                    <p className="svc-knowledge-summary svc-justify">{card.summary}</p>

                    <div
                      id={panelId}
                      className={`svc-knowledge-expand ${isExpanded ? 'open' : ''}`}
                      aria-hidden={!isExpanded}
                    >
                      <div className="svc-knowledge-expand-inner">
                        <p className="svc-knowledge-extra svc-justify">{card.details}</p>
                      </div>
                    </div>

                    <div className="svc-knowledge-footer">
                      <button
                        type="button"
                        className="svc-readmore-btn"
                        aria-expanded={isExpanded}
                        aria-controls={panelId}
                        onClick={() => toggleKnowledge(card.id)}
                      >
                        <span>{isExpanded ? 'Show Less' : 'Read More'}</span>
                        <span aria-hidden="true">{isExpanded ? '−' : '+'}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* 12. FREQUENTLY ASKED QUESTIONS */}
        <section
          ref={faqRef}
          className={`svc-section svc-reveal ${faqVisible ? 'is-visible' : ''}`}
          aria-labelledby={faqHeadingId}
        >
          <div className="svc-container">
            <div className="svc-section-head center">
              <span className="svc-kicker">Common Questions</span>
              <h2 id={faqHeadingId} className="svc-section-title">
                Frequently Asked Questions
              </h2>
              <p className="svc-section-subtitle svc-justify">
                Find clear answers about supported waste streams, service requests, business
                programs, and how Electrofine coordinates responsible collection.
              </p>
            </div>

            <div className="svc-faq-list">
              {FAQ_ITEMS.map((item) => {
                const isOpen = openFaqId === item.id;
                const btnId = `faq-btn-${item.id}`;
                const panelId = `faq-panel-${item.id}`;
                return (
                  <div key={item.id} className={`svc-faq-item ${isOpen ? 'open' : ''}`}>
                    <button
                      id={btnId}
                      type="button"
                      className="svc-faq-trigger"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => handleFaqToggle(item.id)}
                    >
                      <span>{item.question}</span>
                      <span className="svc-faq-symbol" aria-hidden="true">
                        {isOpen ? '−' : '+'}
                      </span>
                    </button>
                    <div
                      id={panelId}
                      role="region"
                      aria-labelledby={btnId}
                      className={`svc-faq-panel ${isOpen ? 'open' : ''}`}
                    >
                      <div className="svc-faq-panel-inner">
                        <p className="svc-faq-answer svc-justify">{item.answer}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 13. FINAL CALL-TO-ACTION SECTION */}
        <div className="svc-container">
          <section
            ref={ctaRef}
            className={`svc-final-cta svc-reveal ${ctaVisible ? 'is-visible' : ''}`}
            aria-labelledby="final-cta-heading"
          >
            <div className="svc-final-cta-decor" aria-hidden="true">
              <ServiceIcon name="recycle" size={140} />
            </div>
            <div className="svc-final-cta-decor-left" aria-hidden="true">
              <ServiceIcon name="leaf" size={120} />
            </div>
            <div className="svc-final-cta-inner">
              <h2 id="final-cta-heading">Your Waste Can Make a Difference!</h2>
              <p className="svc-justify">
                Take the next step towards responsible waste management. Explore our solutions and
                become part of a cleaner, greener future.
              </p>
              <div className="svc-final-cta-actions">
                <button
                  type="button"
                  className="svc-btn svc-btn-white"
                  onClick={handleScrollToServices}
                >
                  Explore Services
                </button>
                <Link to="/contact" className="svc-btn svc-btn-outline-light">
                  Request a Service
                </Link>
              </div>
            </div>
          </section>
        </div>

        {/* 14. ELECTROFINE BRANDING & SOCIAL MEDIA SECTION */}
        <div className="svc-container">
          <section
            ref={brandRef}
            className={`svc-brand-section svc-reveal ${brandVisible ? 'is-visible' : ''}`}
            aria-labelledby="connect-electrofine-heading"
          >
            <div className="svc-brand-inner">
              <div className="svc-brand-logo-wrap">
                <img
                  src="/assets/lg.png"
                  alt="Electrofine Recycling Logo"
                  className="svc-brand-logo"
                />
              </div>
              <h2 id="connect-electrofine-heading" className="svc-brand-heading">
                Connect With Electrofine
              </h2>
              <p className="svc-brand-copy svc-justify">
                Stay connected with us and be part of our journey towards responsible recycling and
                a sustainable future.
              </p>
              <div className="svc-social-list" role="list" aria-label="Official Electrofine social media profiles">
                {SOCIAL_CHANNELS.map((channel) => (
                  <a
                    key={channel.id}
                    role="listitem"
                    href={channel.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={channel.ariaLabel}
                    title={channel.name}
                    className={channel.className}
                  >
                    <SocialBrandIcon id={channel.id} />
                  </a>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Page-Local Service Detail Modal */}
        {selectedService && (
          <div
            className="svc-modal-backdrop"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setSelectedService(null);
              }
            }}
          >
            <div
              className="svc-modal-card"
              role="dialog"
              aria-modal="true"
              aria-labelledby="svc-modal-title"
            >
              <div className="svc-modal-head">
                <div className="svc-modal-title-wrap">
                  <span className="svc-card-icon">
                    <ServiceIcon name={selectedService.id} size={22} />
                  </span>
                  <div>
                    <span className="svc-card-badge" style={{ display: 'inline-block', marginBottom: '6px' }}>
                      {CATEGORY_LABELS[selectedService.category]}
                    </span>
                    <h3 id="svc-modal-title">{selectedService.title}</h3>
                  </div>
                </div>
                <button
                  type="button"
                  className="svc-modal-close"
                  aria-label="Close service details"
                  onClick={() => setSelectedService(null)}
                >
                  ×
                </button>
              </div>

              <p className="svc-card-desc svc-justify">{selectedService.short}</p>
              <p className="svc-card-desc svc-justify" style={{ marginBottom: '16px' }}>
                {selectedService.audienceNote}
              </p>

              <ul className="svc-card-highlights" style={{ marginBottom: 0 }}>
                {selectedService.features.map((feat) => (
                  <li key={feat}>
                    <svg
                      className="svc-check-icon"
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      aria-hidden="true"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <div className="svc-modal-actions">
                <button
                  type="button"
                  className="svc-btn svc-btn-secondary svc-btn-sm"
                  onClick={() => setSelectedService(null)}
                >
                  Close
                </button>
                <Link to="/contact" className="svc-btn svc-btn-primary svc-btn-sm">
                  Request Service
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
