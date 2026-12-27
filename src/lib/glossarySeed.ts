// src/lib/glossarySeed.ts
// The 35 terms the site glossary started with. Migration 0022_glossary.sql inserts exactly these
// (scripts/test-glossary-db.mjs checks the two agree). The glossary itself lives in the database
// (table glossary_terms) and is edited from Admin; this list is only the starting point, and the
// tests' sample dictionary. Changing it does NOT change the live site.

import type { GlossaryEntry } from './glossary.ts';

export type SeedEntry = GlossaryEntry & { subject: string };

export const GLOSSARY_SEED: SeedEntry[] = [
  { id: 'variable', term: 'variable', also: ['variables'], def: 'A letter, like x, that stands for a number we don\'t know yet or that can change.', subject: 'algebra' },
  { id: 'constant', term: 'constant', also: ['constants'], def: 'A number on its own, with no variable attached. In 3x + 5, the constant is 5.', subject: 'algebra' },
  { id: 'coefficient', term: 'coefficient', also: ['coefficients'], def: 'The number multiplied by a variable. In 3x + 5, the coefficient of x is 3.', subject: 'algebra' },
  { id: 'term', term: 'term', also: ['terms'], def: 'One piece of an expression, separated from the others by + or −. 3x + 5 has two terms: 3x and 5.', subject: 'algebra' },
  { id: 'like-terms', term: 'like terms', def: 'Terms with exactly the same variable part, so they can be combined. 3x and −7x are like terms; 3x and 3x² are not.', subject: 'algebra' },
  { id: 'expression', term: 'expression', also: ['expressions'], def: 'Numbers, variables and operations with no equals sign, like 2x − 4.', subject: 'algebra' },
  { id: 'equation', term: 'equation', also: ['equations'], def: 'A statement that two expressions are equal, like 2x − 4 = 10.', subject: 'algebra' },
  { id: 'inequality', term: 'inequality', also: ['inequalities'], def: 'A statement that compares two expressions with <, >, ≤ or ≥, like x + 3 > 7.', subject: 'algebra' },
  { id: 'solution', term: 'solution', also: ['solutions'], def: 'A value of the variable that makes the equation or inequality true.', subject: 'algebra' },
  { id: 'factor', term: 'factor', also: ['factors'], def: 'Something multiplied to make a product. 3 and x + 2 are factors of 3(x + 2).', subject: 'algebra' },
  { id: 'gcf', term: 'greatest common factor', also: ['GCF'], def: 'The largest factor that every term shares. The GCF of 6x and 9 is 3.', subject: 'algebra' },
  { id: 'lcm', term: 'least common multiple', also: ['LCM'], def: 'The smallest number that is a multiple of each number. The LCM of 4 and 6 is 12.', subject: 'algebra' },
  { id: 'monomial', term: 'monomial', also: ['monomials'], def: 'A polynomial with one term, like 5x².', subject: 'algebra' },
  { id: 'binomial', term: 'binomial', also: ['binomials'], def: 'A polynomial with two terms, like x + 3.', subject: 'algebra' },
  { id: 'trinomial', term: 'trinomial', also: ['trinomials'], def: 'A polynomial with three terms, like x² + 5x + 6.', subject: 'algebra' },
  { id: 'polynomial', term: 'polynomial', also: ['polynomials'], def: 'An expression made of terms with whole-number powers of the variable, added or subtracted.', subject: 'algebra' },
  { id: 'quadratic', term: 'quadratic', also: ['quadratics'], def: 'A polynomial whose highest power is 2, like x² − 4x + 3. Its graph is a parabola.', subject: 'algebra' },
  { id: 'slope', term: 'slope', def: 'How steep a line is: the change in y divided by the change in x (rise over run).', subject: 'algebra' },
  { id: 'y-intercept', term: 'y-intercept', def: 'Where a graph crosses the y-axis: the value of y when x = 0.', subject: 'algebra' },
  { id: 'system', term: 'system of equations', also: ['systems of equations'], def: 'Two or more equations that share variables. Its solution makes every equation true at once.', subject: 'algebra' },
  { id: 'population', term: 'population', also: ['populations'], def: 'The whole group you want to know about.', subject: 'statistics' },
  { id: 'sample', term: 'sample', also: ['samples'], def: 'The part of the population you actually collect data from.', subject: 'statistics' },
  { id: 'parameter', term: 'parameter', also: ['parameters'], def: 'A number that describes a population, like μ or σ. Usually unknown.', subject: 'statistics' },
  { id: 'statistic', term: 'statistic', def: 'A number that describes a sample, like x̄ or s. We use it to estimate a parameter.', subject: 'statistics' },
  { id: 'mean', term: 'mean', def: 'The average: add the values and divide by how many there are.', subject: 'statistics' },
  { id: 'median', term: 'median', def: 'The middle value when the data are in order.', subject: 'statistics' },
  { id: 'standard-deviation', term: 'standard deviation', also: ['standard deviations', 'SD'], def: 'A typical distance of the values from the mean. Bigger means more spread out.', subject: 'statistics' },
  { id: 'distribution', term: 'distribution', also: ['distributions'], def: 'What values a variable takes and how often it takes them.', subject: 'statistics' },
  { id: 'normal-distribution', term: 'normal distribution', also: ['normal curve', 'normal model'], def: 'A symmetric, bell-shaped distribution described by its mean μ and standard deviation σ.', subject: 'statistics' },
  { id: 'z-score', term: 'z-score', also: ['z-scores'], def: 'How many standard deviations a value is above (+) or below (−) the mean: z = (value − mean) / SD.', subject: 'statistics' },
  { id: 'sampling-distribution', term: 'sampling distribution', also: ['sampling distributions'], def: 'The distribution of a statistic (like x̄) over many samples of the same size.', subject: 'statistics' },
  { id: 'standard-error', term: 'standard error', def: 'The standard deviation of a sampling distribution. For x̄ it is σ/√n.', subject: 'statistics' },
  { id: 'probability', term: 'probability', also: ['probabilities'], def: 'How likely something is, from 0 (never) to 1 (always).', subject: 'statistics' },
  { id: 'proportion', term: 'proportion', also: ['proportions'], def: 'The fraction of a group with some feature, written as a decimal between 0 and 1.', subject: 'statistics' },
  { id: 'percentile', term: 'percentile', also: ['percentiles'], def: 'The value with that percent of the data at or below it. The 90th percentile is above 90% of the data.', subject: 'statistics' }
];
