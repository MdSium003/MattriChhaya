import type { Msg } from './clinic/model'

/* Helpers for messages between a mother and her clinic. The messages
   themselves live in Supabase (public.messages). */

export type { Msg, Draft } from './clinic/model'

// what she actually said, in her words: the text, or a voice note's transcript
export const saidOf = (m: Pick<Msg, 'kind' | 'body' | 'transcript' | 'speech_review'>) =>
  m.kind === 'voice' ? (m.speech_review ? '' : m.transcript ?? '') : m.body ?? ''

export const unreadOf = (messages: Msg[], patientId: string) =>
  messages.filter((m) => m.patient_id === patientId && m.sender === 'mother' && !m.read_at).length
