import { scanHazards } from './safety.ts';
import type {
  Customer,
  CustomerRecord,
  Expense,
  ExpenseCategory,
  ExpenseLine,
  HazardCategory,
  HazardFlag,
  HazardResolution,
  Invoice,
  InvoiceLine,
  InvoiceStatus,
  Job,
  Nameplate,
  PaymentMethod,
  Supplier,
  WorkReport,
} from './types.ts';

/**
 * A fictional sample company (a small UK heating, plumbing and light
 * electrical business) so every screen can be evaluated with realistic data.
 *
 * Pure and deterministic for a given `now`: all dates are placed relative to
 * it, and IDs are fixed so loading the sample twice overwrites instead of
 * duplicating. All names, addresses and businesses are invented; emails use
 * example.com and phone numbers come from the Ofcom drama ranges.
 *
 * No AI ledger entries are created: privacy statistics must only ever reflect
 * real model runs.
 */

export interface DemoCompany {
  customers: CustomerRecord[];
  suppliers: Supplier[];
  jobs: Job[];
  invoices: Invoice[];
  expenses: Expense[];
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const CALLOUT_CENTS = 4500;
const LABOUR_RATE_CENTS = 6500;
const VAT_RATE = 20;
const PAYMENT_TERMS_DAYS = 14;

const KIND = { customer: 1, supplier: 2, job: 3, invoice: 4, expense: 5 } as const;

/** Stable UUID-shaped id, unique per record type and number. */
function demoId(kind: keyof typeof KIND, n: number): string {
  return `de${KIND[kind]}00000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

const vat = (netCents: number) => Math.round((netCents * VAT_RATE) / 100);
const net = (lines: ExpenseLine[]) => lines.reduce((n, l) => n + Math.round(l.qty * l.unitCents), 0);

/** Date helpers anchored to `now`, in local time like the reports. */
function clock(now: number) {
  const ref = new Date(now);
  const y = ref.getFullYear();
  const m = ref.getMonth();
  const monthStart = new Date(y, m, 1).getTime();
  // Current-month items are at most 12 days back; early in a month they are squeezed in proportionally.
  const scale = Math.min(1, (now - monthStart) / (13 * DAY));
  return {
    /** `k` calendar months back (k >= 1), on `day` (1-28) at hh:mm. */
    on(k: number, day: number, hh: number, mm = 0): number {
      return new Date(y, m - k, day, hh, mm).getTime();
    },
    /** In the current month, about `daysAgo` days back (0-12), at hh:mm when there is room. */
    recent(daysAgo: number, hh: number, mm = 0): number {
      if (scale < 1) return Math.round(now - (daysAgo + 0.05) * DAY * scale);
      const d = new Date(now - daysAgo * DAY);
      d.setHours(hh, mm, 0, 0);
      return Math.min(d.getTime(), now - 30 * MIN);
    },
    /** `ms` after `base`, but never later than part-way (`share`) from `base` to now. */
    after(base: number, ms: number, share = 0.5): number {
      return Math.round(Math.min(base + ms, base + (now - base) * share));
    },
    /** Whether a time in the current month has already happened. */
    past: (t: number) => t < now,
  };
}
type Clock = ReturnType<typeof clock>;

// ---------- Customers ----------

type CustomerKey = 'helen' | 'aisha' | 'graham' | 'rosa' | 'priya' | 'marcus' | 'oliver' | 'sunita' | 'edward' | 'bridget';

interface CustomerDef {
  key: CustomerKey;
  name: string;
  company: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  notes: string;
}

const CUSTOMERS: CustomerDef[] = [
  {
    key: 'helen',
    name: 'Helen Marsh',
    company: '',
    email: 'helen.marsh@example.com',
    phone: '07700 900114',
    address: '27 Wrenfield Road, London SE22 8QX',
    taxId: '',
    notes: 'Annual boiler service every autumn. Indoor cat, keep internal doors closed.',
  },
  {
    key: 'aisha',
    name: 'Aisha Bennett',
    company: '',
    email: 'aisha.bennett@example.com',
    phone: '07700 900287',
    address: '6 Coppergate Mews, London SE15 4LS',
    taxId: '',
    notes: 'Works from home on weekdays. Prefers a text message 30 minutes before arrival.',
  },
  {
    key: 'graham',
    name: 'Graham Pryce',
    company: 'Pryce Residential Lettings',
    email: 'graham.pryce@example.com',
    phone: '07700 900356',
    address: '112 Hollis Park Road, London SE4 1RB',
    taxId: 'GB000472136',
    notes:
      'Landlord with three rental flats: Flats 1 and 2 at 41 Ashcombe Street, and the ground floor flat at 9 Tanner’s Row. Gas safety certificates are due every 12 months. Tenants arrange access; invoices go to Graham.',
  },
  {
    key: 'rosa',
    name: 'Rosa Delgado',
    company: 'Copper Kettle Café',
    email: 'hello.copperkettle@example.com',
    phone: '020 7946 0321',
    address: '3 Lantern Yard, London SE5 8BN',
    taxId: 'GB000318845',
    notes: 'Open 7am to 4pm. Book work before opening or after 4pm. Pays by card on completion.',
  },
  {
    key: 'priya',
    name: 'Dr Priya Raman',
    company: 'Larchwood Dental Practice',
    email: 'accounts.larchwood@example.com',
    phone: '020 7946 0574',
    address: '58 Elmbridge Parade, London SE21 7DP',
    taxId: 'GB000562207',
    notes: 'Planned maintenance agreement renews each year. Out-of-hours work only; the practice manager handles invoices.',
  },
  {
    key: 'marcus',
    name: 'Marcus Hale',
    company: 'Hale & Finch Lettings',
    email: 'maintenance.halefinch@example.com',
    phone: '020 7946 0688',
    address: '210 Rye Hill Lane, London SE15 3JH',
    taxId: 'GB000694410',
    notes: 'Letting agent managing about 40 rentals. Purchase order needed for work over £250. Contact tenants through the agent.',
  },
  {
    key: 'oliver',
    name: 'Oliver Whitcombe',
    company: '',
    email: 'oliver.whitcombe@example.com',
    phone: '07700 900631',
    address: '15 Marlpit Gardens, London SE23 2HN',
    taxId: '',
    notes: '',
  },
  {
    key: 'sunita',
    name: 'Sunita Kaur',
    company: '',
    email: 'sunita.kaur@example.com',
    phone: '07700 900748',
    address: '72 Beechcroft Avenue, London SE19 1TW',
    taxId: '',
    notes: 'Air source heat pump installed in 2023. Service due each year.',
  },
  {
    key: 'edward',
    name: 'Edward Lin',
    company: '',
    email: 'edward.lin@example.com',
    phone: '07700 900815',
    address: 'Flat 9, Quayside Court, 4 Canal Walk, London SE16 2XR',
    taxId: '',
    notes: 'Residents-only parking; ask for a visitor permit.',
  },
  {
    key: 'bridget',
    name: 'Bridget O’Connell',
    company: '',
    email: 'bridget.oconnell@example.com',
    phone: '07700 900902',
    address: '33 Foxley Terrace, London SE26 5PA',
    taxId: '',
    notes: 'Send invoices and reminders by email.',
  },
];

// ---------- Suppliers ----------

type SupplierKey = 'plumbing' | 'electrical' | 'fuel' | 'van' | 'software' | 'electrician';

interface SupplierDef {
  key: SupplierKey;
  name: string;
  contact: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  category: ExpenseCategory;
  notes: string;
}

const SUPPLIERS: SupplierDef[] = [
  {
    key: 'plumbing',
    name: 'Rivergate Plumbing Supplies',
    contact: 'Trade counter',
    email: 'trade.rivergate@example.com',
    phone: '020 7946 0102',
    address: 'Unit 4, Wharfside Trade Park, London SE8 3QF',
    taxId: 'GB000731958',
    category: 'parts',
    notes: 'Trade account, 30 days. Next-day delivery on orders before 3pm.',
  },
  {
    key: 'electrical',
    name: 'Meridale Electrical Wholesale',
    contact: 'Sales desk',
    email: 'sales.meridale@example.com',
    phone: '020 7946 0215',
    address: '18 Foundry Lane, London SE1 3PL',
    taxId: 'GB000825314',
    category: 'parts',
    notes: 'Trade account. Collect from the counter or order by email.',
  },
  {
    key: 'fuel',
    name: 'Roadwise Fuel Card',
    contact: 'Account services',
    email: 'accounts.roadwise@example.com',
    phone: '020 7946 0419',
    address: 'PO Box 4417, London EC1A 9ZZ',
    taxId: 'GB000917462',
    category: 'fuel',
    notes: 'Monthly statement, paid by direct debit.',
  },
  {
    key: 'van',
    name: 'Thameside Van Leasing',
    contact: 'Customer accounts',
    email: 'accounts.thameside@example.com',
    phone: '020 7946 0533',
    address: '7 Riverside Business Centre, London SE10 0QJ',
    taxId: 'GB000604187',
    category: 'vehicle',
    notes: 'Three-year lease on the work van, including servicing. Direct debit on the 1st.',
  },
  {
    key: 'software',
    name: 'Tallyhouse Software',
    contact: 'Billing',
    email: 'billing.tallyhouse@example.com',
    phone: '020 7946 0760',
    address: '5 Printworks Yard, London E2 8DD',
    taxId: 'GB000258931',
    category: 'office',
    notes: 'Monthly subscription for accounts and bookkeeping software.',
  },
  {
    key: 'electrician',
    name: 'K. Mensah Electrical',
    contact: 'Kwame Mensah',
    email: 'k.mensah.electrical@example.com',
    phone: '07700 900511',
    address: '41 Gilbey Road, London SE18 6RT',
    taxId: '',
    category: 'subcontract',
    notes: 'Approved electrician for inspection and testing. Not VAT registered.',
  },
];

// ---------- Jobs ----------

interface PartDef {
  name: string;
  qty: number;
  /** Selling price per unit on the invoice, in pence. */
  sellCents: number;
}

interface HazardDef {
  category: HazardCategory;
  resolved?: { resolution: HazardResolution; afterHours: number; note: string };
}

interface InvoicePlan {
  status: InvoiceStatus;
  /** Hours from sign-off to issue (0-48). */
  issueAfterHours: number;
  /** Days from issue to payment, for paid invoices. */
  paidAfterDays?: number;
  paymentMethod?: PaymentMethod;
  notes: string;
}

interface JobDef {
  n: number;
  customer: CustomerKey;
  start: number;
  hours: number;
  title: string;
  note: string;
  report: Omit<WorkReport, 'parts'>;
  parts: PartDef[];
  nameplate?: Nameplate;
  hazard?: HazardDef;
  signed: boolean;
  followUpsDone?: string[];
  invoice?: InvoicePlan;
}

const BANK_NOTE = 'Thank you for your business. Payment within 14 days by bank transfer, please quote the invoice number.';
const CARD_NOTE = 'Paid by card on completion. Thank you for your business.';

function jobDefs(t: Clock): JobDef[] {
  return [
    {
      n: 1,
      customer: 'rosa',
      start: t.on(5, 6, 16, 15),
      hours: 5.5,
      title: 'Café water heater replacement',
      note: `cafe, under-counter water heater in back kitchen dead - no hot water at hand basin or pot wash sink. old 30L unit approx 14 yrs, element open circuit, tank heavily scaled. rosa ok'd replacement at 4pm. drained + removed old unit, fitted new 80L unvented water heater on wall bracket, new inlet control group, tundish + 22mm discharge to drain under pot wash. 2x new 15mm isolation valves, approx 4m 15mm copper. filled, purged air, tested T&P + expansion relief - ok. heater stat 60C, 52C at hand basin after 30s, 58C at pot wash. no TMV on hand basin - recommend one, quote. left manual + commissioning sheet in office drawer. register warranty`,
      report: {
        equipment: '80 L unvented commercial water heater',
        location: 'Copper Kettle Café, back kitchen under the pot wash counter',
        summary: 'Replaced the failed 30 L under-counter water heater with a new 80 L unvented unit. Hot water is back at the hand basin and pot wash sink, and the safety valves were tested.',
        problem: 'No hot water at the hand basin or pot wash sink. The 14-year-old 30 L heater had an open-circuit element and a heavily scaled tank.',
        actions: [
          'Drained down and removed the old 30 L water heater.',
          'Fitted a new 80 L unvented water heater on a wall bracket.',
          'Fitted a new inlet control group, tundish and 22 mm discharge pipe to the drain.',
          'Fitted two new 15 mm isolation valves and about 4 m of 15 mm copper pipe.',
          'Filled and purged the heater, then tested the temperature and pressure relief and expansion relief valves.',
          'Left the manual and commissioning sheet in the office drawer.',
        ],
        readings: [
          { label: 'Heater thermostat', value: '60', unit: '°C' },
          { label: 'Hand basin after 30 s', value: '52', unit: '°C' },
          { label: 'Pot wash sink', value: '58', unit: '°C' },
        ],
        status: 'resolved',
        follow_ups: ['Register the water heater warranty with the manufacturer.', 'Send Rosa a quote for a thermostatic mixing valve on the hand basin.'],
        hazards: [],
      },
      parts: [
        { name: '80 L unvented commercial water heater', qty: 1, sellCents: 152000 },
        { name: 'Inlet control group 15 mm', qty: 1, sellCents: 8900 },
        { name: 'Tundish 15/22 mm', qty: 1, sellCents: 2400 },
        { name: 'Isolation valve 15 mm', qty: 2, sellCents: 650 },
        { name: '15 mm copper tube (per metre)', qty: 4, sellCents: 450 },
      ],
      nameplate: {
        manufacturer: 'Example Thermal Co.',
        model_number: 'ETC-CW80U',
        serial_number: 'CW80U-25-004417',
        manufacture_year: '2025',
        ratings: ['80 L', '3 kW, 230 V ~ 50 Hz', 'Max inlet pressure 0.35 MPa (3.5 bar)', 'T&P relief 7 bar / 90 °C'],
      },
      signed: true,
      followUpsDone: ['Register the water heater warranty with the manufacturer.'],
      invoice: { status: 'paid', issueAfterHours: 14, paidAfterDays: 0.1, paymentMethod: 'card', notes: CARD_NOTE },
    },
    {
      n: 2,
      customer: 'aisha',
      start: t.on(5, 15, 9, 0),
      hours: 1.5,
      title: 'Pressure relief valve replacement',
      note: `combi in kitchen losing pressure, 1.5 bar down to 0.5 over 2 days, aisha topping up most days. PRV discharge pipe outside back wall dripping. expansion vessel precharge 0.2 bar - flat, recharged to 1.0 bar with foot pump, holding after 15 mins. old PRV passing, replaced 1x PRV 3 bar. refilled to 1.4 bar cold, added inhibitor 250ml, bled rads. ran CH 20 min, 1.9 bar hot, no drip from discharge. asked aisha to text photo of gauge in a week`,
      report: {
        equipment: 'Combination boiler, sealed heating system',
        location: 'Kitchen wall cupboard; discharge pipe on the rear wall',
        summary: 'Fixed the pressure loss on the heating system by recharging the flat expansion vessel and replacing the passing pressure relief valve.',
        problem: 'System pressure fell from 1.5 bar to 0.5 bar over two days and the relief valve discharge pipe was dripping outside.',
        actions: [
          'Recharged the expansion vessel from 0.2 bar to 1.0 bar and checked it held for 15 minutes.',
          'Replaced the passing 3 bar pressure relief valve.',
          'Refilled the system to 1.4 bar cold and added 250 ml of inhibitor.',
          'Bled the radiators and ran the heating for 20 minutes with no drip from the discharge pipe.',
        ],
        readings: [
          { label: 'Expansion vessel precharge, before', value: '0.2', unit: 'bar' },
          { label: 'Expansion vessel precharge, after', value: '1.0', unit: 'bar' },
          { label: 'System pressure, cold', value: '1.4', unit: 'bar' },
          { label: 'System pressure, hot', value: '1.9', unit: 'bar' },
        ],
        status: 'resolved',
        follow_ups: ['Check the pressure gauge photo from Aisha in one week.'],
        hazards: [],
      },
      parts: [
        { name: 'Pressure relief valve 3 bar 15 mm', qty: 1, sellCents: 2800 },
        { name: 'Central heating inhibitor 250 ml', qty: 1, sellCents: 1500 },
      ],
      signed: true,
      followUpsDone: ['Check the pressure gauge photo from Aisha in one week.'],
      invoice: { status: 'paid', issueAfterHours: 2, paidAfterDays: 6, paymentMethod: 'bank_transfer', notes: BANK_NOTE },
    },
    {
      n: 3,
      customer: 'helen',
      start: t.on(5, 24, 10, 0),
      hours: 1.5,
      title: 'Annual boiler service',
      note: `annual service combi in kitchen cupboard. cleaned condensate trap, replaced trap seal - perished. burner + heat exchanger visually ok, electrodes ok gap 3.5mm. FGA CO 6ppm CO2 9.1% ratio 0.0007 pass. inlet working pressure 20.4mbar. system 1.3 bar cold. flue terminal clearances ok. benchmark updated. helen asked about powerflush - rads cold at bottom in back bedroom, send quote`,
      report: {
        equipment: 'Gas combination boiler',
        location: 'Kitchen cupboard',
        summary: 'Annual service completed. Combustion readings are within limits and the perished condensate trap seal was replaced.',
        problem: 'Routine annual service. The back bedroom radiators are cold at the bottom, which suggests sludge in the system.',
        actions: [
          'Cleaned the condensate trap and replaced the perished trap seal.',
          'Inspected the burner, heat exchanger and electrodes.',
          'Ran a flue gas analysis and checked the gas inlet working pressure.',
          'Checked the flue terminal clearances and updated the Benchmark log.',
        ],
        readings: [
          { label: 'CO', value: '6', unit: 'ppm' },
          { label: 'CO2', value: '9.1', unit: '%' },
          { label: 'CO/CO2 ratio', value: '0.0007', unit: '' },
          { label: 'Gas inlet working pressure', value: '20.4', unit: 'mbar' },
          { label: 'System pressure, cold', value: '1.3', unit: 'bar' },
        ],
        status: 'resolved',
        follow_ups: ['Send Helen a quote for a powerflush.'],
        hazards: [],
      },
      parts: [{ name: 'Condensate trap seal', qty: 1, sellCents: 650 }],
      signed: true,
      invoice: { status: 'paid', issueAfterHours: 1, paidAfterDays: 0.2, paymentMethod: 'card', notes: CARD_NOTE },
    },
    {
      n: 4,
      customer: 'graham',
      start: t.on(4, 7, 8, 0),
      hours: 6,
      title: 'Unvented cylinder replacement, Flat 2',
      note: `flat 2 41 ashcombe st. tenant reports no hot water + water coming from tundish. old unvented cyl leaking at base, inner tank corroded, 17 yrs old, not repairable. graham approved replacement by phone. drained down, removed old cyl, fitted new 210L unvented, new 18L exp vessel, new tundish + 22mm discharge to gully. commissioned: inlet 3.0 bar, vessel precharge 3.0 bar, T&P + ERV tested ok, stat set 60C. 58C at kitchen tap. G3 commissioning cert left with tenant, copy to graham. register warranty + notify building control`,
      report: {
        equipment: '210 L unvented hot water cylinder',
        location: 'Flat 2, 41 Ashcombe Street, airing cupboard',
        summary: 'Replaced the leaking 17-year-old unvented cylinder with a new 210 L unit, expansion vessel and discharge pipework. Hot water restored and the system commissioned.',
        problem: 'No hot water and water discharging from the tundish. The old cylinder was leaking at the base because the inner tank had corroded, and it could not be repaired.',
        actions: [
          'Drained down and removed the old cylinder.',
          'Fitted a new 210 L unvented cylinder and an 18 L expansion vessel.',
          'Fitted a new tundish and 22 mm discharge pipe to the gully.',
          'Commissioned the system and tested the temperature and pressure relief and expansion relief valves.',
          'Left the G3 commissioning certificate with the tenant and sent a copy to the landlord.',
        ],
        readings: [
          { label: 'Inlet pressure', value: '3.0', unit: 'bar' },
          { label: 'Expansion vessel precharge', value: '3.0', unit: 'bar' },
          { label: 'Cylinder thermostat', value: '60', unit: '°C' },
          { label: 'Kitchen tap', value: '58', unit: '°C' },
        ],
        status: 'resolved',
        follow_ups: ['Notify building control through the competent person scheme.', 'Register the cylinder warranty with the manufacturer.'],
        hazards: [],
      },
      parts: [
        { name: '210 L unvented hot water cylinder', qty: 1, sellCents: 142000 },
        { name: 'Expansion vessel 18 L', qty: 1, sellCents: 8900 },
        { name: 'Tundish 15/22 mm', qty: 1, sellCents: 2400 },
        { name: '22 mm copper tube (per metre)', qty: 4, sellCents: 950 },
      ],
      nameplate: {
        manufacturer: 'Example Thermal Co.',
        model_number: 'ETC-UV210',
        serial_number: 'UV210-24-009318',
        manufacture_year: '2024',
        ratings: ['Capacity 210 L', 'Max working pressure 3.0 bar', 'T&P relief 7 bar / 90 °C', 'Immersion 3 kW, 230 V'],
      },
      signed: true,
      followUpsDone: ['Notify building control through the competent person scheme.', 'Register the cylinder warranty with the manufacturer.'],
      invoice: { status: 'paid', issueAfterHours: 40, paidAfterDays: 12, paymentMethod: 'bank_transfer', notes: BANK_NOTE },
    },
    {
      n: 5,
      customer: 'oliver',
      start: t.on(4, 16, 9, 15),
      hours: 3,
      title: 'Leak repair under hall floor',
      note: `damp patch on kitchen floor by back door, water meter turning with all taps off. lifted 2 boards in hall, found pinhole leak on 15mm cold main under floor where pipe sits on joist, pipe corroded at the contact point. isolated at stop tap, cut out approx 600mm, replaced with new 15mm copper + 2x compression couplers, clipped + lagged both sides of joist. restored supply, meter still, no weep after 20 min. static 3.2 bar. boards left up to dry out, oliver ok for me to come back and refit`,
      report: {
        equipment: '15 mm cold water main',
        location: 'Under the hall floor, next to the kitchen',
        summary: 'Found and repaired a pinhole leak on the cold water main under the hall floor. The supply is restored and the meter is still with all taps off.',
        problem: 'A damp patch by the back door and the water meter turning with all taps off. The 15 mm cold main had corroded where it rested on a joist.',
        actions: [
          'Lifted two hall floorboards and traced the leak to the 15 mm cold main.',
          'Isolated the supply at the stop tap and cut out about 600 mm of corroded pipe.',
          'Fitted new 15 mm copper pipe with two compression couplers, then clipped and lagged it on both sides of the joist.',
          'Restored the supply and checked for leaks for 20 minutes.',
        ],
        readings: [
          { label: 'Mains static pressure', value: '3.2', unit: 'bar' },
          { label: 'Leak check after repair', value: '20', unit: 'min, no weep' },
        ],
        status: 'needs_follow_up',
        follow_ups: ['Return to refit the hall floorboards once the void has dried out.'],
        hazards: [],
      },
      parts: [
        { name: '15 mm copper tube (per metre)', qty: 1, sellCents: 450 },
        { name: '15 mm compression coupler', qty: 2, sellCents: 380 },
        { name: 'Pipe insulation 15 mm (per metre)', qty: 2, sellCents: 250 },
      ],
      signed: true,
      followUpsDone: ['Return to refit the hall floorboards once the void has dried out.'],
      invoice: { status: 'paid', issueAfterHours: 20, paidAfterDays: 3, paymentMethod: 'cash', notes: BANK_NOTE },
    },
    {
      n: 6,
      customer: 'marcus',
      start: t.on(3, 22, 13, 30),
      hours: 2,
      title: 'Socket replacement, 17 Orchard Row',
      note: `hale & finch, 17 orchard row, tenant home. double socket in living room cracked front plate + loose in wall, back box lugs snapped. 2nd double in front bedroom also cracked, 2 more in kitchen old + discoloured. isolated ring at CU. replaced 4x double sockets + 2x metal back boxes. tests: ring r1 0.42 r2 0.68 ohm, IR >200 Mohm, Zs 0.61 ohm at furthest socket, RCD 18ms. polarity ok. restored power. minor works cert to agent`,
      report: {
        equipment: 'Ring final circuit sockets',
        location: '17 Orchard Row (managed by Hale & Finch), living room, front bedroom and kitchen',
        summary: 'Replaced four damaged double sockets and two broken back boxes on the ring circuit, then tested the circuit and restored power.',
        problem: 'A double socket in the living room had a cracked front plate and was loose in the wall because the back box lugs had snapped. Three more sockets were cracked or worn.',
        actions: [
          'Isolated the ring circuit at the consumer unit.',
          'Replaced four double sockets and two metal back boxes.',
          'Tested ring continuity, insulation resistance, earth fault loop impedance, RCD trip time and polarity.',
          'Restored power and sent the minor works certificate to the agent.',
        ],
        readings: [
          { label: 'Ring continuity r1', value: '0.42', unit: 'Ω' },
          { label: 'Ring continuity r2', value: '0.68', unit: 'Ω' },
          { label: 'Insulation resistance', value: '>200', unit: 'MΩ' },
          { label: 'Zs at furthest socket', value: '0.61', unit: 'Ω' },
          { label: 'RCD trip time', value: '18', unit: 'ms' },
        ],
        status: 'resolved',
        follow_ups: ['Email the minor works certificate to Hale & Finch.'],
        hazards: [],
      },
      parts: [
        { name: 'Double switched socket, white', qty: 4, sellCents: 950 },
        { name: '35 mm metal back box', qty: 2, sellCents: 450 },
      ],
      signed: true,
      followUpsDone: ['Email the minor works certificate to Hale & Finch.'],
      invoice: { status: 'paid', issueAfterHours: 18, paidAfterDays: 21, paymentMethod: 'bank_transfer', notes: BANK_NOTE },
    },
    {
      n: 7,
      customer: 'bridget',
      start: t.on(2, 2, 8, 30),
      hours: 6,
      title: 'Radiator valves and three radiators',
      note: `replace rad valves throughout + 3 rads. 7 rads, old valves seized and weeping at glands. front room, back bed + bathroom rads rusted through at bottom seam, pinholes. drained system, replaced 3x rads 600x1000 double panel, 7x TRV + 7x lockshield 15mm. fitted magnetic filter on return by boiler. refilled, inhibitor 500ml, bled + balanced, dT approx 11C each rad. system 1.4 bar cold. front room valve tail slight weep after fill - tightened, dry after 30 min, check next visit. bridget wants invoice by email`,
      report: {
        equipment: 'Radiators and radiator valves (7 radiators)',
        location: 'Whole house',
        summary: 'Replaced all seven pairs of radiator valves, three corroded radiators, and fitted a magnetic filter. The system is refilled, inhibited and balanced.',
        problem: 'The radiator valves were seized and weeping at the glands, and three radiators had rusted through at the bottom seam.',
        actions: [
          'Drained the heating system.',
          'Replaced three radiators with 600 × 1000 mm double panel radiators.',
          'Replaced seven thermostatic radiator valves and seven lockshield valves.',
          'Fitted a magnetic system filter on the return near the boiler.',
          'Refilled the system, added 500 ml of inhibitor, then bled and balanced the radiators.',
          'Tightened a weeping valve tail in the front room and checked it was dry after 30 minutes.',
        ],
        readings: [
          { label: 'Flow/return difference per radiator', value: '11', unit: '°C' },
          { label: 'System pressure, cold', value: '1.4', unit: 'bar' },
        ],
        status: 'resolved',
        follow_ups: ['Check the front room radiator valve tail for weeping on the next visit.'],
        hazards: [],
      },
      parts: [
        { name: 'Double panel radiator 600 × 1000 mm', qty: 3, sellCents: 17500 },
        { name: 'Thermostatic radiator valve 15 mm', qty: 7, sellCents: 2600 },
        { name: 'Lockshield valve 15 mm', qty: 7, sellCents: 900 },
        { name: 'Magnetic system filter 22 mm', qty: 1, sellCents: 11500 },
        { name: 'Central heating inhibitor 500 ml', qty: 1, sellCents: 1800 },
      ],
      signed: true,
      invoice: { status: 'sent', issueAfterHours: 16, notes: 'Thank you, Bridget. Payment within 14 days by bank transfer, please quote the invoice number.' },
    },
    {
      n: 8,
      customer: 'sunita',
      start: t.on(2, 16, 10, 0),
      hours: 3,
      title: 'Heat pump annual service',
      note: `annual service ASHP rear garden. cleaned evaporator coil, cleared leaves from fan guard + base tray, condensate drain blocked with leaves - cleared, flows ok. primary circulator noisy, bearing rumble - picked up new pump from merchant at lunch, fitted. replaced 2 anti vibration feet, perished. suction 8.3 bar discharge 25.1 bar. flow 45C return 40C, dT 5K. leak detector round service valves + brazed joints - nothing found. cleaned strainer on primary. glycol 25% ok. weather comp curve lowered 0.6 to 0.5 at sunita's request. running normal, next service 12 months`,
      report: {
        equipment: 'Air source heat pump, 8 kW',
        location: 'Rear garden, unit on wall brackets',
        summary: 'Annual heat pump service completed. The noisy primary circulating pump and two perished anti-vibration feet were replaced, and the unit is running normally.',
        problem: 'Routine annual service. The primary circulating pump had a worn bearing and the condensate drain was blocked with leaves.',
        actions: [
          'Cleaned the evaporator coil and cleared leaves from the fan guard and base tray.',
          'Cleared the blocked condensate drain.',
          'Replaced the primary circulating pump and two anti-vibration feet.',
          'Checked refrigerant pressures and leak-tested the service valves and brazed joints.',
          'Cleaned the primary strainer and checked the glycol concentration.',
          'Lowered the weather compensation curve from 0.6 to 0.5 at the customer’s request.',
        ],
        readings: [
          { label: 'Suction pressure', value: '8.3', unit: 'bar' },
          { label: 'Discharge pressure', value: '25.1', unit: 'bar' },
          { label: 'Flow temperature', value: '45', unit: '°C' },
          { label: 'Return temperature', value: '40', unit: '°C' },
          { label: 'Glycol concentration', value: '25', unit: '%' },
        ],
        status: 'resolved',
        follow_ups: ['Book the next heat pump service in 12 months.'],
        hazards: [],
      },
      parts: [
        { name: 'Primary circulating pump', qty: 1, sellCents: 34500 },
        { name: 'Anti-vibration foot', qty: 2, sellCents: 1450 },
      ],
      nameplate: {
        manufacturer: 'Northwold Heating',
        model_number: 'NW AeroHeat 8',
        serial_number: 'NWA8-23-071552',
        manufacture_year: '2023',
        ratings: ['Heating output 8 kW (A7/W35)', 'Refrigerant R32, 1.4 kg', '230 V 1~ 50 Hz', 'IPX4'],
      },
      signed: true,
      invoice: { status: 'paid', issueAfterHours: 3, paidAfterDays: 5, paymentMethod: 'bank_transfer', notes: BANK_NOTE },
    },
    {
      n: 9,
      customer: 'priya',
      start: t.on(1, 9, 8, 0),
      hours: 6,
      title: 'Consumer unit inspection and upgrade',
      note: `periodic inspection of CU + circuits at practice, out of hours, with kwame (subbie, testing). old 10 way board, no RCD protection on surgery 2 + reception socket circuits. replaced board with new 14 way metal clad CU, 10x RCBO type A, fitted SPD type 2. tested all circuits: IR >200 Mohm, Zs max 0.92 ohm, RCBO trip times 14-22ms. labelled board + new circuit chart. EICR satisfactory after remedials. compressor room fused spur unlabelled - labelled. send EICR to practice manager, retest due 5 yrs`,
      report: {
        equipment: 'Consumer unit and final circuits',
        location: 'Larchwood Dental Practice, ground floor plant cupboard',
        summary: 'Periodic inspection completed. The old consumer unit without RCD protection was replaced with a 14-way metal clad unit with RCBOs and surge protection, and the installation is now satisfactory.',
        problem: 'The old 10-way board gave no RCD protection to the surgery 2 and reception socket circuits.',
        actions: [
          'Inspected and tested the consumer unit and all final circuits out of hours.',
          'Replaced the board with a 14-way metal clad consumer unit with ten type A RCBOs.',
          'Fitted a type 2 surge protection device.',
          'Labelled the board, the compressor room fused spur and fitted a new circuit chart.',
          'Issued a satisfactory EICR after the remedial work.',
        ],
        readings: [
          { label: 'Insulation resistance, all circuits', value: '>200', unit: 'MΩ' },
          { label: 'Maximum Zs', value: '0.92', unit: 'Ω' },
          { label: 'RCBO trip times', value: '14–22', unit: 'ms' },
        ],
        status: 'resolved',
        follow_ups: ['Email the EICR to the practice manager.', 'Book the next periodic inspection in five years.'],
        hazards: [],
      },
      parts: [
        { name: 'Consumer unit, 14-way metal clad', qty: 1, sellCents: 26500 },
        { name: 'RCBO type A', qty: 10, sellCents: 5200 },
        { name: 'Surge protection device type 2', qty: 1, sellCents: 11500 },
      ],
      signed: true,
      followUpsDone: ['Email the EICR to the practice manager.'],
      invoice: { status: 'sent', issueAfterHours: 26, notes: 'Thank you for your business. Payment within 14 days by bank transfer, please quote the invoice number and your purchase order.' },
    },
    {
      n: 10,
      customer: 'graham',
      start: t.on(1, 19, 9, 0),
      hours: 5,
      title: 'Landlord gas safety checks, three flats',
      note: `landlord gas safety checks: 41 ashcombe st flats 1 + 2, then 9 tanners row. ashcombe both flats: boilers + hobs ok, readings in range. tanners row: hob ok, gas fire front room spillage test pass. boiler: flue seal at boiler collar corroded and loose, analyser picking up flue products at the joint. turned boiler off + labelled do not use while I got seal kit from van. replaced flue collar seal + clamp, retested: FGA CO 9ppm CO2 9.4% ratio 0.0010, no products at joint. tightness test pass, 0 drop. boiler back in service. CP12s issued, all pass after repair. no co alarm in tanners row boiler cupboard - fitted 1. send certs to graham`,
      report: {
        equipment: 'Gas appliances in three rental flats (boilers, hobs, gas fire)',
        location: 'Flats 1 and 2, 41 Ashcombe Street; ground floor flat, 9 Tanner’s Row',
        summary: 'Annual landlord gas safety checks completed in three flats. A corroded flue seal on the Tanner’s Row boiler was found, the boiler was made safe and repaired, and all appliances passed.',
        problem: 'Annual landlord gas safety checks. At 9 Tanner’s Row the flue seal at the boiler collar was corroded and loose, letting flue products out at the joint.',
        actions: [
          'Checked the boilers and hobs in Flats 1 and 2 at 41 Ashcombe Street.',
          'Checked the hob and carried out a spillage test on the gas fire at 9 Tanner’s Row.',
          'Turned off and labelled the Tanner’s Row boiler, then replaced the flue collar seal and clamp.',
          'Re-tested combustion and gas tightness and put the boiler back into service.',
          'Fitted a carbon monoxide alarm in the Tanner’s Row boiler cupboard.',
          'Issued gas safety certificates for all three flats.',
        ],
        readings: [
          { label: 'CO after repair (Tanner’s Row)', value: '9', unit: 'ppm' },
          { label: 'CO2 after repair (Tanner’s Row)', value: '9.4', unit: '%' },
          { label: 'CO/CO2 ratio after repair', value: '0.0010', unit: '' },
          { label: 'Gas tightness test drop', value: '0', unit: 'mbar' },
        ],
        status: 'needs_follow_up',
        follow_ups: ['Send the gas safety certificates for all three flats to Graham.'],
        hazards: ['Corroded, loose flue seal at the Tanner’s Row boiler collar letting flue products out at the joint. Boiler turned off and labelled, then repaired and re-tested.'],
      },
      parts: [
        { name: 'Flue collar seal and clamp kit', qty: 1, sellCents: 3800 },
        { name: 'Carbon monoxide alarm', qty: 1, sellCents: 2800 },
      ],
      nameplate: {
        manufacturer: 'Northwold Heating',
        model_number: 'NW System 24',
        serial_number: 'NWS24-14-220318',
        manufacture_year: '2014',
        ratings: ['Gas G20, 20 mbar', 'Heat input 24 kW', 'Max flow temperature 80 °C', 'IPX4D'],
      },
      hazard: {
        category: 'flue',
        resolved: {
          resolution: 'made_safe',
          afterHours: 2.5,
          note: 'Replaced the flue collar seal and clamp. Re-tested: no flue products at the joint, CO 9 ppm, ratio 0.0010.',
        },
      },
      signed: true,
      followUpsDone: ['Send the gas safety certificates for all three flats to Graham.'],
      invoice: { status: 'paid', issueAfterHours: 20, paidAfterDays: 9, paymentMethod: 'bank_transfer', notes: BANK_NOTE },
    },
    {
      n: 11,
      customer: 'marcus',
      start: t.recent(6, 14, 0),
      hours: 1,
      title: 'Diverter valve fault, 5 Wharf Cottages',
      note: `hale & finch, 5 wharf cottages. combi - heating fine, hot water only lukewarm 35C at kitchen tap, gets hotter with heating on. diverter valve sticking part way to CH. plate hex + flow sensor checked ok. need diverter valve cartridge, not on van - ordered from merchant, due thurs. tenant has kettle + electric shower meantime. back to fit once part in, confirm time via agent`,
      report: {
        equipment: 'Gas combination boiler, diverter valve',
        location: '5 Wharf Cottages (managed by Hale & Finch), kitchen',
        summary: 'Hot water is only lukewarm because the diverter valve is sticking part way towards the heating side. A replacement cartridge has been ordered.',
        problem: 'Hot water reaches only 35 °C at the kitchen tap and gets hotter when the heating is on. The diverter valve sticks part way towards central heating.',
        actions: [
          'Diagnosed a sticking diverter valve.',
          'Checked the plate heat exchanger and flow sensor, both working.',
          'Ordered a diverter valve cartridge from the merchant.',
        ],
        readings: [{ label: 'Hot water at kitchen tap', value: '35', unit: '°C' }],
        status: 'needs_follow_up',
        follow_ups: ['Fit the diverter valve cartridge when the part arrives.', 'Confirm the return visit time with the tenant through Hale & Finch.'],
        hazards: [],
      },
      parts: [{ name: 'Diverter valve cartridge', qty: 1, sellCents: 8400 }],
      signed: false,
      followUpsDone: ['Confirm the return visit time with the tenant through Hale & Finch.'],
    },
    {
      n: 12,
      customer: 'edward',
      start: t.recent(2, 10, 0),
      hours: 2,
      title: 'Boiler service and fan replacement',
      note: `annual service, combi in kitchen. fan noisy on start up - bearing rumble, worse from cold. replaced fan assembly + gasket. cleaned condensate trap, electrodes + burner ok. FGA CO 11ppm CO2 9.3% ratio 0.0012. gas working pressure 20.1mbar. system 1.2 bar cold. runs quiet now. parking: need visitor permit for flat 9 next time, ask edward to leave one`,
      report: {
        equipment: 'Gas combination boiler',
        location: 'Flat 9, Quayside Court, kitchen',
        summary: 'Annual service completed and the noisy combustion fan was replaced. The boiler runs quietly and combustion readings are within limits.',
        problem: 'The combustion fan rumbled on start-up because of a worn bearing, worse from cold.',
        actions: [
          'Replaced the fan assembly and gasket.',
          'Cleaned the condensate trap and inspected the electrodes and burner.',
          'Ran a flue gas analysis and checked the gas working pressure.',
        ],
        readings: [
          { label: 'CO', value: '11', unit: 'ppm' },
          { label: 'CO2', value: '9.3', unit: '%' },
          { label: 'CO/CO2 ratio', value: '0.0012', unit: '' },
          { label: 'Gas working pressure', value: '20.1', unit: 'mbar' },
          { label: 'System pressure, cold', value: '1.2', unit: 'bar' },
        ],
        status: 'resolved',
        follow_ups: ['Ask Edward to leave a visitor parking permit for the next visit.'],
        hazards: [],
      },
      parts: [
        { name: 'Boiler fan assembly', qty: 1, sellCents: 18500 },
        { name: 'Fan gasket', qty: 1, sellCents: 900 },
      ],
      nameplate: {
        manufacturer: 'Example Thermal Co.',
        model_number: 'ETC Combi 28',
        serial_number: 'EC28-17-553901',
        manufacture_year: '2017',
        ratings: ['Gas G20, 20 mbar', 'Heat input 24.5 kW (CH) / 28.6 kW (DHW)', '230 V ~ 50 Hz, 110 W', 'IPX5D'],
      },
      signed: true,
      invoice: { status: 'draft', issueAfterHours: 0.5, notes: BANK_NOTE },
    },
    {
      n: 13,
      customer: 'aisha',
      start: t.recent(1, 17, 30),
      hours: 1,
      title: 'Scorched kitchen socket',
      note: `kitchen ring tripping RCD when kettle + toaster on together. double socket by cooker hood has scorch marks on faceplate, live terminal loose, insulation brown + brittle at the terminal. isolated kitchen ring at CU, lock off fitted. need new socket + back box and test rest of ring, IR test not done yet - ran out of time. told aisha not to reset breaker, fridge on extension lead from hall. back tomorrow 8am`,
      report: {
        equipment: 'Kitchen ring final circuit, double socket by the cooker hood',
        location: 'Kitchen',
        summary: 'The kitchen ring circuit is isolated and locked off after a scorched double socket with a loose live terminal was found. The socket replacement and full circuit testing are still to do.',
        problem: 'The RCD tripped when the kettle and toaster ran together. The double socket by the cooker hood had scorch marks, a loose live terminal and brittle insulation.',
        actions: ['Isolated the kitchen ring at the consumer unit and fitted a lock-off.', 'Told the customer not to reset the breaker.'],
        readings: [],
        status: 'unsafe',
        follow_ups: ['Replace the scorched double socket and back box.', 'Test insulation resistance and continuity on the whole kitchen ring.'],
        hazards: ['Scorched double socket with a loose live terminal and brittle insulation. Circuit isolated and locked off.'],
      },
      parts: [],
      hazard: { category: 'electrical' },
      signed: false,
    },
    {
      n: 14,
      customer: 'graham',
      start: t.recent(0, 9, 15),
      hours: 0.75,
      title: 'Weeping radiator valve, Flat 1',
      note: `flat 1, 41 ashcombe st. tenant reports drip under bedroom rad onto laminate. lockshield valve gland weeping. isolated rad, repacked gland with PTFE, tightened, also remade the tail joint on TRV side - was damp. dry after 20 min with CH running. laminate slightly swollen by rad - tenant to let graham know. system 1.3 bar`,
      report: {
        equipment: 'Bedroom radiator valves',
        location: 'Flat 1, 41 Ashcombe Street, front bedroom',
        summary: 'Stopped a slow drip from the bedroom radiator by repacking the lockshield valve gland and remaking the valve tail joint.',
        problem: 'The lockshield valve gland was weeping and the tail joint on the thermostatic valve side was damp, dripping onto the laminate floor.',
        actions: ['Isolated the radiator.', 'Repacked the lockshield valve gland and tightened it.', 'Remade the tail joint on the thermostatic valve side.', 'Ran the heating for 20 minutes and checked both joints were dry.'],
        readings: [{ label: 'System pressure', value: '1.3', unit: 'bar' }],
        status: 'resolved',
        follow_ups: ['Tell Graham that the laminate next to the bedroom radiator is slightly swollen.'],
        hazards: [],
      },
      parts: [],
      signed: false,
    },
  ];
}

// ---------- Expenses ----------

interface ExpenseDef {
  n: number;
  date: number;
  supplier: SupplierKey;
  category?: ExpenseCategory;
  reference: string;
  lines: ExpenseLine[];
  /** False for suppliers that charge no VAT. */
  vat?: boolean;
  jobN?: number;
  paid?: boolean;
}

function expenseDefs(t: Clock): ExpenseDef[] {
  const defs: ExpenseDef[] = [
    {
      n: 1,
      date: t.on(5, 5, 15, 30),
      supplier: 'plumbing',
      reference: 'RPS-104882',
      jobN: 1,
      lines: [
        { description: '80 L unvented commercial water heater', qty: 1, unitCents: 86000 },
        { description: 'Inlet control group 15 mm', qty: 1, unitCents: 5400 },
        { description: 'Tundish 15/22 mm', qty: 1, unitCents: 1300 },
        { description: 'Isolation valve 15 mm', qty: 2, unitCents: 380 },
        { description: '15 mm copper tube, 3 m length', qty: 2, unitCents: 860 },
      ],
    },
    {
      n: 2,
      date: t.on(5, 12, 16, 10),
      supplier: 'plumbing',
      category: 'materials',
      reference: 'RPS-105317',
      lines: [
        { description: 'Compression and solder fittings, assorted', qty: 1, unitCents: 6840 },
        { description: 'PTFE tape', qty: 10, unitCents: 85 },
        { description: 'Flux and lead-free solder', qty: 2, unitCents: 1150 },
      ],
    },
    {
      n: 3,
      date: t.on(4, 6, 15, 45),
      supplier: 'plumbing',
      reference: 'RPS-107264',
      jobN: 4,
      lines: [
        { description: '210 L unvented hot water cylinder', qty: 1, unitCents: 79500 },
        { description: 'Expansion vessel 18 L', qty: 1, unitCents: 5200 },
        { description: 'Tundish 15/22 mm', qty: 1, unitCents: 1300 },
        { description: '22 mm copper tube, 3 m length', qty: 2, unitCents: 1790 },
      ],
    },
    {
      n: 4,
      date: t.on(3, 10, 11, 20),
      supplier: 'electrical',
      category: 'materials',
      reference: 'MEW-55120',
      lines: [
        { description: '2.5 mm² twin and earth cable, 50 m', qty: 1, unitCents: 4650 },
        { description: 'Wago connectors, box of 50', qty: 1, unitCents: 1490 },
        { description: 'Double switched socket, white', qty: 6, unitCents: 480 },
        { description: '35 mm metal back box', qty: 4, unitCents: 210 },
      ],
    },
    {
      n: 5,
      date: t.on(3, 27, 14, 30),
      supplier: 'plumbing',
      reference: 'RPS-110935',
      jobN: 7,
      lines: [
        { description: 'Double panel radiator 600 × 1000 mm', qty: 3, unitCents: 9800 },
        { description: 'Thermostatic radiator valve 15 mm', qty: 7, unitCents: 1480 },
        { description: 'Lockshield valve 15 mm', qty: 7, unitCents: 520 },
        { description: 'Magnetic system filter 22 mm', qty: 1, unitCents: 7100 },
        { description: 'Central heating inhibitor 500 ml', qty: 1, unitCents: 1050 },
      ],
    },
    {
      n: 6,
      date: t.on(2, 27, 13, 50),
      supplier: 'electrical',
      reference: 'MEW-58874',
      jobN: 9,
      lines: [
        { description: 'Consumer unit, 14-way metal clad', qty: 1, unitCents: 13800 },
        { description: 'RCBO type A', qty: 10, unitCents: 2850 },
        { description: 'Surge protection device type 2', qty: 1, unitCents: 7100 },
      ],
    },
    {
      n: 7,
      date: t.on(2, 9, 8, 40),
      supplier: 'plumbing',
      category: 'materials',
      reference: 'RPS-112408',
      lines: [
        { description: 'Central heating cleaner 1 L', qty: 2, unitCents: 1290 },
        { description: 'Pipe clips 15 mm, bag of 50', qty: 1, unitCents: 690 },
        { description: 'Silicone sealant, clear', qty: 3, unitCents: 520 },
      ],
    },
    {
      n: 8,
      date: t.on(2, 16, 12, 30),
      supplier: 'plumbing',
      reference: 'RPS-113051',
      jobN: 8,
      lines: [
        { description: 'Primary circulating pump', qty: 1, unitCents: 21500 },
        { description: 'Anti-vibration foot', qty: 2, unitCents: 780 },
      ],
    },
    {
      n: 9,
      date: t.recent(5, 11, 20),
      supplier: 'plumbing',
      reference: 'RPS-118627',
      jobN: 11,
      paid: false,
      lines: [{ description: 'Diverter valve cartridge', qty: 1, unitCents: 5400 }],
    },
    {
      n: 10,
      date: t.on(1, 14, 16, 0),
      supplier: 'plumbing',
      category: 'materials',
      reference: 'RPS-116702',
      lines: [
        { description: 'Compression and solder fittings, assorted', qty: 1, unitCents: 5320 },
        { description: 'Leak detection spray', qty: 2, unitCents: 640 },
        { description: 'Pipe insulation 15 mm, 1 m lengths', qty: 10, unitCents: 140 },
      ],
    },
    {
      n: 11,
      date: t.on(1, 19, 16, 40),
      supplier: 'plumbing',
      reference: 'RPS-117019',
      jobN: 10,
      lines: [
        { description: 'Flue collar seal and clamp kit', qty: 1, unitCents: 2200 },
        { description: 'Carbon monoxide alarm', qty: 1, unitCents: 1500 },
      ],
    },
    {
      n: 12,
      date: t.recent(3, 15, 10),
      supplier: 'plumbing',
      reference: 'RPS-118340',
      jobN: 12,
      lines: [
        { description: 'Boiler fan assembly', qty: 1, unitCents: 12100 },
        { description: 'Fan gasket', qty: 1, unitCents: 450 },
      ],
    },
    {
      n: 13,
      date: t.on(3, 4, 8, 0),
      supplier: 'plumbing',
      reference: 'RPS-109114',
      lines: [
        { description: 'Combination boiler 30 kW', qty: 1, unitCents: 104500 },
        { description: 'Magnetic system filter 22 mm', qty: 1, unitCents: 7100 },
        { description: 'Horizontal flue kit', qty: 1, unitCents: 6000 },
        { description: 'Powerflush chemical pack', qty: 1, unitCents: 4200 },
      ],
    },
    {
      n: 14,
      date: t.recent(8, 9, 30),
      supplier: 'plumbing',
      category: 'materials',
      reference: 'RPS-118105',
      lines: [{ description: 'TMV cartridge and strainer kit', qty: 2, unitCents: 2300 }],
    },
    {
      n: 15,
      date: t.on(1, 10, 9, 0),
      supplier: 'electrician',
      reference: 'KME-0237',
      jobN: 9,
      vat: false,
      paid: false,
      lines: [{ description: 'Electrician: inspection and testing at Larchwood Dental Practice, 1 day', qty: 1, unitCents: 32000 }],
    },
    {
      n: 16,
      date: t.on(3, 20, 12, 15),
      supplier: 'plumbing',
      category: 'tools',
      reference: 'RPS-110288',
      lines: [
        { description: 'Press-fit crimping jaws 15 mm and 22 mm', qty: 1, unitCents: 24900 },
        { description: 'Flue gas analyser annual calibration', qty: 1, unitCents: 6500 },
      ],
    },
  ];

  // Recurring overheads, one per calendar month; the current month only once the date has passed.
  // Litres per month, indexed by months back minus one.
  const litres = [141.6, 128.3, 152.7, 146.1, 137.9];
  for (let k = 5; k >= 0; k--) {
    const lease = t.on(k, 1, 9, 0);
    if (k > 0 || t.past(lease)) {
      defs.push({
        n: 20 + k,
        date: lease,
        supplier: 'van',
        reference: `TVL-DD-${String(4106 - k).padStart(5, '0')}`,
        lines: [{ description: 'Van lease, monthly rental including servicing', qty: 1, unitCents: 29900 }],
      });
    }
    const software = t.on(k, 3, 7, 0);
    if (k > 0 || t.past(software)) {
      defs.push({
        n: 40 + k,
        date: software,
        supplier: 'software',
        reference: `TSW-${String(88310 - k).padStart(6, '0')}`,
        lines: [{ description: 'Accounts and bookkeeping software, monthly plan', qty: 1, unitCents: 2900 }],
      });
    }
    // Fuel card statements arrive at the end of the month, so the current month has none yet.
    if (k > 0) {
      defs.push({
        n: 30 + k,
        date: t.on(k, 28, 6, 0),
        supplier: 'fuel',
        reference: `RFC-ST-${String(7720 - k).padStart(5, '0')}`,
        lines: [{ description: 'Diesel, litres (monthly statement)', qty: litres[k - 1], unitCents: 121 }],
      });
    }
  }
  return defs;
}

// ---------- Invoices without a job (project and contract work) ----------

interface StandaloneInvoiceDef {
  /** Id number; from 101 up so it never collides with the job-based invoices. */
  n: number;
  customer: CustomerKey;
  issueDate: number;
  status: InvoiceStatus;
  paidAfterDays?: number;
  paymentMethod?: PaymentMethod;
  lines: InvoiceLine[];
  notes: string;
}

function standaloneInvoiceDefs(t: Clock): StandaloneInvoiceDef[] {
  return [
    {
      n: 101,
      customer: 'marcus',
      issueDate: t.on(3, 12, 17, 0),
      status: 'paid',
      paidAfterDays: 18,
      paymentMethod: 'bank_transfer',
      lines: [
        { kind: 'part', description: 'Combination boiler 30 kW', qty: 1, unitCents: 165000 },
        { kind: 'part', description: 'Magnetic system filter 22 mm', qty: 1, unitCents: 11500 },
        { kind: 'part', description: 'Horizontal flue kit', qty: 1, unitCents: 9500 },
        { kind: 'labour', description: 'Labour: boiler replacement and system flush', qty: 24, unitCents: LABOUR_RATE_CENTS },
        { kind: 'other', description: 'Powerflush, 8 radiators', qty: 1, unitCents: 38000 },
        { kind: 'other', description: 'Building regulations notification', qty: 1, unitCents: 3500 },
      ],
      notes: 'Boiler replacement at 3 Marsh Lane as quoted (quote Q-0112). Thank you for your business. Payment within 14 days by bank transfer, please quote the invoice number.',
    },
    {
      n: 102,
      customer: 'priya',
      issueDate: t.recent(5, 10, 0),
      status: 'sent',
      lines: [
        { kind: 'other', description: 'Planned maintenance agreement, annual fee', qty: 1, unitCents: 168000 },
        { kind: 'other', description: 'Thermostatic mixing valve service and fail-safe test', qty: 6, unitCents: 4500 },
        { kind: 'part', description: 'TMV cartridge and strainer kit', qty: 2, unitCents: 3800 },
        { kind: 'other', description: 'Legionella temperature monitoring, quarterly visit', qty: 1, unitCents: 9500 },
      ],
      notes: 'Annual renewal of your planned maintenance agreement. Payment within 14 days by bank transfer, please quote the invoice number and your purchase order.',
    },
  ];
}

// ---------- Build ----------

export function buildDemoCompany(now: number): DemoCompany {
  const t = clock(now);
  const defs = jobDefs(t);

  const customerByKey = new Map(CUSTOMERS.map((c, i) => [c.key, { def: c, id: demoId('customer', i + 1) }]));
  const contact = (key: CustomerKey): Customer => {
    const c = customerByKey.get(key)!.def;
    return { name: c.name, address: c.address, email: c.email, phone: c.phone };
  };

  const supplierByKey = new Map(SUPPLIERS.map((s, i) => [s.key, { def: s, id: demoId('supplier', i + 1) }]));
  const jobIdOf = (n: number) => demoId('job', n);

  // Jobs
  const jobs: Job[] = defs.map((d) => {
    const end = t.after(d.start, d.hours * HOUR, 0.6);
    const signedOff = d.signed ? t.after(end, 15 * MIN, 0.6) : undefined;
    const hazards: HazardFlag[] = [];
    if (d.hazard) {
      const flag = scanHazards(d.note).find((f) => f.category === d.hazard?.category);
      if (flag) {
        const r = d.hazard.resolved;
        hazards.push(r ? { ...flag, resolution: r.resolution, resolvedAt: t.after(d.start, r.afterHours * HOUR, 0.5), note: r.note } : flag);
      }
    }
    const followUpsAt = d.followUpsDone?.length ? t.after(signedOff ?? end, 2 * DAY, 0.7) : 0;
    const job: Job = {
      id: jobIdOf(d.n),
      createdAt: d.start,
      updatedAt: Math.max(end, signedOff ?? 0, followUpsAt),
      title: d.title,
      customer: contact(d.customer),
      customerId: customerByKey.get(d.customer)!.id,
      language: 'English',
      rawNote: d.note,
      photos: [],
      report: { ...d.report, parts: d.parts.map((p) => ({ name: p.name, qty: p.qty })) },
      hazards,
      ledger: [],
      labourHours: d.hours,
      demo: true,
    };
    if (d.nameplate) job.nameplate = d.nameplate;
    if (signedOff) job.signedOff = signedOff;
    if (d.followUpsDone?.length) job.followUpsDone = [...d.followUpsDone];
    return job;
  });

  // Customers: created shortly before their first visit.
  const customers: CustomerRecord[] = CUSTOMERS.map((c) => {
    const { id } = customerByKey.get(c.key)!;
    const first = Math.min(...jobs.filter((j) => j.customerId === id).map((j) => j.createdAt));
    const createdAt = first - 2 * DAY - 3 * HOUR;
    return {
      id,
      createdAt,
      updatedAt: createdAt,
      name: c.name,
      company: c.company,
      email: c.email,
      phone: c.phone,
      address: c.address,
      taxId: c.taxId,
      notes: c.notes,
      demo: true,
    };
  });

  // Suppliers: set up before the first bill.
  const suppliers: Supplier[] = SUPPLIERS.map((s, i) => {
    const createdAt = t.on(6, 20 + i, 10, 0);
    return {
      id: supplierByKey.get(s.key)!.id,
      createdAt,
      updatedAt: createdAt,
      name: s.name,
      contact: s.contact,
      email: s.email,
      phone: s.phone,
      address: s.address,
      taxId: s.taxId,
      category: s.category,
      notes: s.notes,
      demo: true,
    };
  });

  // Invoices
  type Draft = Omit<Invoice, 'number'>;
  const drafts: Draft[] = [];
  const finishInvoice = (base: Omit<Draft, 'createdAt' | 'updatedAt' | 'dueDate' | 'taxRate' | 'ledger' | 'demo'>, paidAfterDays?: number, paymentMethod?: PaymentMethod): Draft => {
    const inv: Draft = {
      ...base,
      createdAt: base.issueDate,
      updatedAt: base.issueDate,
      dueDate: base.issueDate + PAYMENT_TERMS_DAYS * DAY,
      taxRate: VAT_RATE,
      ledger: [],
      demo: true,
    };
    if (base.status === 'sent' || base.status === 'paid') {
      inv.sentAt = base.issueDate;
    }
    if (base.status === 'paid') {
      inv.paidAt = t.after(base.issueDate, (paidAfterDays ?? 0) * DAY + 2 * HOUR, 0.8);
      inv.paymentMethod = paymentMethod ?? 'bank_transfer';
      inv.updatedAt = inv.paidAt;
    }
    return inv;
  };

  for (const d of defs) {
    if (!d.invoice) continue;
    const job = jobs.find((j) => j.id === jobIdOf(d.n))!;
    const issueDate = t.after(job.signedOff ?? job.updatedAt, d.invoice.issueAfterHours * HOUR, 0.5);
    const lines: InvoiceLine[] = [
      { kind: 'callout', description: 'Call-out / visit', qty: 1, unitCents: CALLOUT_CENTS },
      { kind: 'labour', description: `Labour: ${d.report.equipment}`, qty: d.hours, unitCents: LABOUR_RATE_CENTS },
      ...d.parts.map((p): InvoiceLine => ({ kind: 'part', description: p.name, qty: p.qty, unitCents: p.sellCents })),
    ];
    drafts.push(
      finishInvoice(
        {
          id: demoId('invoice', d.n),
          issueDate,
          customerId: job.customerId,
          customer: { ...job.customer },
          jobId: job.id,
          lines,
          notes: d.invoice.notes,
          status: d.invoice.status,
        },
        d.invoice.paidAfterDays,
        d.invoice.paymentMethod,
      ),
    );
  }
  for (const s of standaloneInvoiceDefs(t)) {
    drafts.push(
      finishInvoice(
        {
          id: demoId('invoice', s.n),
          issueDate: s.issueDate,
          customerId: customerByKey.get(s.customer)!.id,
          customer: contact(s.customer),
          lines: s.lines,
          notes: s.notes,
          status: s.status,
        },
        s.paidAfterDays,
        s.paymentMethod,
      ),
    );
  }
  const invoices: Invoice[] = drafts
    .toSorted((a, b) => a.issueDate - b.issueDate || a.id.localeCompare(b.id))
    .map((inv, i) => ({ ...inv, number: `INV-${String(i + 1).padStart(4, '0')}` }));

  // Expenses
  const expenses: Expense[] = expenseDefs(t)
    .map((e): Expense => {
      const supplier = supplierByKey.get(e.supplier)!;
      const createdAt = t.after(e.date, 3 * HOUR, 0.5);
      const exp: Expense = {
        id: demoId('expense', e.n),
        createdAt,
        updatedAt: createdAt,
        date: e.date,
        supplierId: supplier.id,
        supplierName: supplier.def.name,
        category: e.category ?? supplier.def.category,
        reference: e.reference,
        lines: e.lines.map((l) => ({ ...l })),
        taxCents: e.vat === false ? 0 : vat(net(e.lines)),
        paid: e.paid ?? true,
        notes: '',
        ledger: [],
        demo: true,
      };
      if (e.jobN) exp.jobId = jobIdOf(e.jobN);
      return exp;
    })
    .toSorted((a, b) => a.date - b.date || a.id.localeCompare(b.id));

  return { customers, suppliers, jobs, invoices, expenses };
}
