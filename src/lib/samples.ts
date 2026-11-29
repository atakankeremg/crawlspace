import type { Customer } from './types';

export interface SampleJob {
  key: string;
  label: string;
  customer: Customer;
  language: string;
  note: string;
  nameplate?: string;
}

/** Realistic, fictional jobs so anyone can try the full flow in seconds. */
export const SAMPLE_JOBS: SampleJob[] = [
  {
    key: 'boiler-gas',
    label: 'Boiler repair with a gas smell',
    customer: { name: 'Maria Lopez', address: '14 Elm Street, Springfield', email: 'maria.lopez@example.com', phone: '+1 555 010 4477' },
    language: 'Spanish',
    note: `boiler in basement, no heat since sat. pressure low 0.4 bar, found weeping pressure relief valve, replaced 1x PRV 3 bar, refilled to 1.5 bar, bled rads upstairs, boiler fires ok now flow temp 68C. smell of gas near meter?? capped nothing, told Maria to call gas co emergency line, didnt test. her son let me in, his number 555-0142. she wants invoice by email + asked about annual service price`,
    nameplate: '/samples/nameplate-boiler.jpg',
  },
  {
    key: 'heatpump-service',
    label: 'Routine heat pump service',
    customer: { name: 'Daniel Okafor', address: '220 Harbor Road, Unit 4', email: 'd.okafor@example.com', phone: '' },
    language: 'English',
    note: `annual service air source heat pump, rear garden. cleaned evaporator coil, cleared leaves from fan guard, checked condensate drain - clear. suction 8.1 bar, discharge 24.6 bar, delta T 5.2K on flow/return. replaced 2 anti vibration feet (perished). no refrigerant leak found with detector. controller firmware already latest. all running normal, next service in 12 months`,
  },
  {
    key: 'socket-scorch',
    label: 'Tripping circuit, scorched socket',
    customer: { name: 'Priya Shah', address: '9 Kingsway Court', email: 'priya.shah@example.com', phone: '+44 7700 900123' },
    language: 'English',
    note: `kitchen ring tripping RCD when kettle + microwave on. found double socket behind fridge with scorch marks and melted insulation on live conductor, loose terminal. isolated circuit at consumer unit and fitted lock off. need to replace socket + check rest of ring, insulation resistance test not done yet - no time. customer has no kitchen power tonight, told Priya not to reset breaker. back tomorrow 9am`,
  },
];
