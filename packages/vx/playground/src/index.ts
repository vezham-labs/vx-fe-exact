export const defaultDue = '2027-01-21'
export const sections = [
  { id: 'form', label: { en: 'Form', ta: 'படிவம்' } },
  { id: 'people', label: { en: 'People', ta: 'நபர்கள்' } },
  { id: 'states', label: { en: 'States', ta: 'நிலை' } },
  { id: 'profile', label: { en: 'Account', ta: 'கணக்கு' } }
] as const
export const people = [
  { id: 1, name: 'Anika Lee', role: { en: 'Owner', ta: 'உரிமையாளர்' } },
  { id: 2, name: 'Maya Ravi', role: { en: 'Editor', ta: 'ஆசிரியர்' } },
  { id: 3, name: 'Sam Reed', role: { en: 'Viewer', ta: 'பார்வையாளர்' } }
] as const
export const states = [
  {
    id: 'loading',
    label: { en: 'Loading', ta: 'ஏற்றம்' },
    title: { en: 'Loading tasks', ta: 'பணிகள் ஏற்றப்படுகின்றன' },
    detail: { en: 'Getting the latest list…', ta: 'பட்டியலைப் பெறுகிறோம்…' },
    actionLabel: { en: 'Finish loading', ta: 'நிறைவு செய்' },
    next: 'success'
  },
  {
    id: 'empty',
    label: { en: 'Empty', ta: 'காலி' },
    title: { en: 'No tasks yet', ta: 'பணிகள் இல்லை' },
    detail: {
      en: 'Create your first task to get started.',
      ta: 'முதல் பணியை உருவாக்குக.'
    },
    actionLabel: { en: 'Create task', ta: 'பணி உருவாக்கு' },
    next: 'form'
  },
  {
    id: 'error',
    label: { en: 'Error', ta: 'பிழை' },
    title: { en: 'Could not save', ta: 'சேமிக்க இயலவில்லை' },
    detail: {
      en: 'Your draft is safe. Try saving again.',
      ta: 'வரைவு பாதுகாப்பாக உள்ளது. மீண்டும் முயல்க.'
    },
    actionLabel: { en: 'Retry', ta: 'மீண்டும் முயல்க' },
    next: 'success'
  },
  {
    id: 'success',
    label: { en: 'Saved', ta: 'சேமிப்பு' },
    title: { en: 'Up to date', ta: 'புதுப்பிக்கப்பட்டது' },
    detail: {
      en: 'All changes are saved.',
      ta: 'அனைத்து மாற்றங்களும் சேமிக்கப்பட்டன.'
    },
    actionLabel: { en: 'Start over', ta: 'மீண்டும்' },
    next: 'loading'
  }
] as const

export type Section = (typeof sections)[number]['id']
export type Mode = (typeof states)[number]['id']
export type Locale = 'en' | 'ta'
