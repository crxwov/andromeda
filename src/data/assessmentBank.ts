import type { AgeGroup, AssessmentQuestion } from '../../shared/types';
import { DOMAINS, FEAR_CATALOG, QUESTIONS_PART_1 } from './assessmentBankPart1';
import { QUESTIONS_PART_2 } from './assessmentBankPart2';
import { computeScreenerResults, getScreenerQuestions } from './screenings';

export { DOMAINS, FEAR_CATALOG, computeScreenerResults };

export function getAllAssessmentQuestions(ageGroup: AgeGroup): AssessmentQuestion[] {
  return [...QUESTIONS_PART_1, ...QUESTIONS_PART_2, ...getScreenerQuestions(ageGroup)];
}

export function getQuestionsByDomain(ageGroup: AgeGroup) {
  const all = getAllAssessmentQuestions(ageGroup);
  return DOMAINS.map((domain) => ({
    domain,
    questions: all.filter((q) => q.domainId === domain.id),
  }));
}
