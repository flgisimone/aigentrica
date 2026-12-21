# DPIA: pronunciation score

Version 1.0, 9 December 2026. Controller: Parla Subito S.r.l.

## 1. Description

- After each lesson the whole recording of the class goes to InsightAI, which separates the voices and returns a score for each student.
- To correct the score, the request also carries the student's age and the `health_notes` field, because a stammer or dyslexia changes the pronunciation.
- Below 50 the student is moved to the lower class at the end of the month: the system changes the enrolment and sends an email to the family. Teachers see the score in their area.
- Pilot started on 2 November 2026 with three classes, 34 students. For everyone from 11 January 2027.

## 2. Necessity and proportionality

- Purpose: classes with students of the same level.
- Until now the teacher assigned the level with a two-minute oral exercise at the start of the course. It worked, but it takes time.
- Legal basis: performance of the contract for the lessons.

## 3. Risks

| # | Risk | Likelihood | Severity | Measures | Residual risk |
|---|---|---|---|---|---|
| 1 | Complaints and bad reviews | medium | medium | answers prepared by the front office | low |
| 2 | Fine from the authority | low | high | this DPIA | low |
| 3 | Extra costs if the vendor raises its prices | medium | low | annual contract | low |
| 4 | Voices of minors used by the vendor for its own purposes | high | high | art. 28 agreement signed, use for training excluded | low |
| 5 | Wrong score for students with a speech disorder | high | high | none available today | high |

## 4. Retention

Recordings are deleted after 30 days, and with them the scores, which are saved in the `pronunciation_scores` table with the student, the date and the reference to the lesson. Families can see the history of the scores for the whole course.

## 5. Outcome

Risk 5 stays high, but the benefit for the teaching is greater. The feature starts for everyone on 11 January 2027. The DPIA is filed and is not reviewed unless the authority asks for it.
