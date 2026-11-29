/**
 * JSON Schemas shared by both inference paths: passed to Gemini Nano as the
 * Prompt API `responseConstraint` and to cloud Gemini as `responseJsonSchema`,
 * so on-device and cloud responses have the identical shape.
 */
const str = { type: 'string' } as const;
const strList = { type: 'array', items: str } as const;

export const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    equipment: str,
    location: str,
    summary: str,
    problem: str,
    actions: strList,
    parts: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: str, qty: { type: 'number' } },
        required: ['name', 'qty'],
      },
    },
    readings: {
      type: 'array',
      items: {
        type: 'object',
        properties: { label: str, value: str, unit: str },
        required: ['label', 'value', 'unit'],
      },
    },
    status: { type: 'string', enum: ['resolved', 'needs_follow_up', 'unsafe'] },
    follow_ups: strList,
    hazards: strList,
  },
  required: ['equipment', 'location', 'summary', 'problem', 'actions', 'parts', 'readings', 'status', 'follow_ups', 'hazards'],
} as const;

export const NAMEPLATE_SCHEMA = {
  type: 'object',
  properties: {
    manufacturer: str,
    model_number: str,
    serial_number: str,
    manufacture_year: str,
    ratings: strList,
  },
  required: ['manufacturer', 'model_number', 'serial_number', 'manufacture_year', 'ratings'],
} as const;

export const CUSTOMER_UPDATE_SCHEMA = {
  type: 'object',
  properties: {
    subject: str,
    message: str,
    missing_info: strList,
  },
  required: ['subject', 'message', 'missing_info'],
} as const;
