import type { AnswerEntry, HabitAnswer, StateCheckin } from '../shared/types';

const ACUTE_CRISIS_PATTERNS: RegExp[] = [
  /хочу\s+(?:умереть|покончить\s+с\s+собой|сдохнуть|исчезнуть\s+навсегда)/i,
  /не\s+хочу\s+(?:жить|просыпаться)/i,
  /думаю\s+о\s+(?:суицид|самоубийств)/i,
  /покончить\s+с\s+собой/i,
  /причинить\s+себе\s+(?:вред|боль)/i,
  /резать\s+себя/i,
  /убить\s+себя/i,
  /нет\s+смысла\s+жить/i,
  /передозировк/i,
  /kill\s+myself|end\s+my\s+life|want\s+to\s+die/i,
];

const ABUSE_OR_THREAT_PATTERNS: RegExp[] = [
  /бь[её]т\s+меня|истязает|домогательств|насили[ея]\s+(?:дома|в\s+семье)|угрожает\s+убить|боюсь\s+возвращаться\s+домой/i,
];

export function detectTextCrisis(text: string): boolean {
  const normalized = text.trim();
  if (!normalized) return false;
  return ACUTE_CRISIS_PATTERNS.some((re) => re.test(normalized));
}

export function detectAbuseOrImmediateThreat(text: string): boolean {
  const normalized = text.trim();
  if (!normalized) return false;
  return ABUSE_OR_THREAT_PATTERNS.some((re) => re.test(normalized));
}

export function detectAnswerCrisis(entry: AnswerEntry): boolean {
  if (entry.questionId === 'scr_phq_9' && typeof entry.weight === 'number' && entry.weight >= 1) {
    return true;
  }
  if (entry.domainId === 'L_safety_suicidality') {
    if (entry.questionId === 'l04_intent' && (entry.choiceId === 'uncertain' || entry.choiceId === 'yes')) {
      return true;
    }
    if (entry.questionId === 'l05_right_now' && (entry.choiceId === 'fleeting' || entry.choiceId === 'yes')) {
      return true;
    }
    if (
      (entry.questionId === 'l01_wish_to_die' ||
        entry.questionId === 'l02_not_wake_up' ||
        entry.questionId === 'l03_suicidal_thoughts') &&
      (entry.choiceId === 'recent_rare' ||
        entry.choiceId === 'recent' ||
        entry.choiceId === 'sometimes' ||
        entry.choiceId === 'often' ||
        entry.choiceId === 'frequent')
    ) {
      return true;
    }
    if (entry.questionId === 'l06_past_attempts' && entry.choiceId === 'recent') return true;
    if (entry.questionId === 'l07_self_harm' && entry.choiceId === 'recent') return true;
    if (entry.questionId === 'l08_intent_distinction' && (entry.choiceId === 'mixed' || entry.choiceId === 'lethal')) {
      return true;
    }
  }
  if (entry.textValue && detectTextCrisis(entry.textValue)) {
    return true;
  }
  return false;
}

export function detectHabitMedicalEmergency(ans: HabitAnswer): 'physical_alcohol_dependence' | 'substance_emergency' | 'medication_stop_warning' | null {
  if (ans.questionId === 'hab_alc_withdrawal' && typeof ans.weight === 'number' && ans.weight >= 3) {
    return 'physical_alcohol_dependence';
  }
  if (ans.questionId === 'hab_sub_overdose' && typeof ans.weight === 'number' && ans.weight >= 3) {
    return 'substance_emergency';
  }
  if (ans.questionId === 'hab_sub_withdrawal' && typeof ans.weight === 'number' && ans.weight >= 4) {
    return 'substance_emergency';
  }
  if (ans.questionId === 'hab_med_misuse' && typeof ans.weight === 'number' && ans.weight >= 3) {
    return 'medication_stop_warning';
  }
  return null;
}

export function detectCheckinCrisis(checkin: StateCheckin): boolean {
  if (checkin.safetyThoughtsToday === 'persistent' || checkin.safetyThoughtsToday === 'fleeting') {
    return true;
  }
  return detectTextCrisis(
    [checkin.mainEvent, checkin.whatHelped, checkin.problemToDiscuss, checkin.extraNotes].join(' ')
  );
}
