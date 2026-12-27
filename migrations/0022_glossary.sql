-- migrations/0022_glossary.sql
-- The site-wide glossary (dotted-underline vocabulary) moves from src/lib/glossary.ts into the
-- database, edited from Admin. `also_json` is a JSON array of other written forms (plurals, short
-- forms). `subject` only groups terms in the Admin list.
-- Safe to run twice: the table is created if missing and each seed row is added only if its id is
-- free, so a re-run never overwrites a definition edited since. Run before the code that uses it deploys.
CREATE TABLE IF NOT EXISTS glossary_terms (
  id         TEXT PRIMARY KEY,
  term       TEXT NOT NULL,
  also_json  TEXT NOT NULL DEFAULT '[]',
  def        TEXT NOT NULL,
  subject    TEXT NOT NULL DEFAULT 'general',
  updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO glossary_terms (id, term, also_json, def, subject, updated_at) VALUES
  ('variable', 'variable', '["variables"]', 'A letter, like x, that stands for a number we don''t know yet or that can change.', 'algebra', 0),
  ('constant', 'constant', '["constants"]', 'A number on its own, with no variable attached. In 3x + 5, the constant is 5.', 'algebra', 0),
  ('coefficient', 'coefficient', '["coefficients"]', 'The number multiplied by a variable. In 3x + 5, the coefficient of x is 3.', 'algebra', 0),
  ('term', 'term', '["terms"]', 'One piece of an expression, separated from the others by + or −. 3x + 5 has two terms: 3x and 5.', 'algebra', 0),
  ('like-terms', 'like terms', '[]', 'Terms with exactly the same variable part, so they can be combined. 3x and −7x are like terms; 3x and 3x² are not.', 'algebra', 0),
  ('expression', 'expression', '["expressions"]', 'Numbers, variables and operations with no equals sign, like 2x − 4.', 'algebra', 0),
  ('equation', 'equation', '["equations"]', 'A statement that two expressions are equal, like 2x − 4 = 10.', 'algebra', 0),
  ('inequality', 'inequality', '["inequalities"]', 'A statement that compares two expressions with <, >, ≤ or ≥, like x + 3 > 7.', 'algebra', 0),
  ('solution', 'solution', '["solutions"]', 'A value of the variable that makes the equation or inequality true.', 'algebra', 0),
  ('factor', 'factor', '["factors"]', 'Something multiplied to make a product. 3 and x + 2 are factors of 3(x + 2).', 'algebra', 0),
  ('gcf', 'greatest common factor', '["GCF"]', 'The largest factor that every term shares. The GCF of 6x and 9 is 3.', 'algebra', 0),
  ('lcm', 'least common multiple', '["LCM"]', 'The smallest number that is a multiple of each number. The LCM of 4 and 6 is 12.', 'algebra', 0),
  ('monomial', 'monomial', '["monomials"]', 'A polynomial with one term, like 5x².', 'algebra', 0),
  ('binomial', 'binomial', '["binomials"]', 'A polynomial with two terms, like x + 3.', 'algebra', 0),
  ('trinomial', 'trinomial', '["trinomials"]', 'A polynomial with three terms, like x² + 5x + 6.', 'algebra', 0),
  ('polynomial', 'polynomial', '["polynomials"]', 'An expression made of terms with whole-number powers of the variable, added or subtracted.', 'algebra', 0),
  ('quadratic', 'quadratic', '["quadratics"]', 'A polynomial whose highest power is 2, like x² − 4x + 3. Its graph is a parabola.', 'algebra', 0),
  ('slope', 'slope', '[]', 'How steep a line is: the change in y divided by the change in x (rise over run).', 'algebra', 0),
  ('y-intercept', 'y-intercept', '[]', 'Where a graph crosses the y-axis: the value of y when x = 0.', 'algebra', 0),
  ('system', 'system of equations', '["systems of equations"]', 'Two or more equations that share variables. Its solution makes every equation true at once.', 'algebra', 0),
  ('population', 'population', '["populations"]', 'The whole group you want to know about.', 'statistics', 0),
  ('sample', 'sample', '["samples"]', 'The part of the population you actually collect data from.', 'statistics', 0),
  ('parameter', 'parameter', '["parameters"]', 'A number that describes a population, like μ or σ. Usually unknown.', 'statistics', 0),
  ('statistic', 'statistic', '[]', 'A number that describes a sample, like x̄ or s. We use it to estimate a parameter.', 'statistics', 0),
  ('mean', 'mean', '[]', 'The average: add the values and divide by how many there are.', 'statistics', 0),
  ('median', 'median', '[]', 'The middle value when the data are in order.', 'statistics', 0),
  ('standard-deviation', 'standard deviation', '["standard deviations","SD"]', 'A typical distance of the values from the mean. Bigger means more spread out.', 'statistics', 0),
  ('distribution', 'distribution', '["distributions"]', 'What values a variable takes and how often it takes them.', 'statistics', 0),
  ('normal-distribution', 'normal distribution', '["normal curve","normal model"]', 'A symmetric, bell-shaped distribution described by its mean μ and standard deviation σ.', 'statistics', 0),
  ('z-score', 'z-score', '["z-scores"]', 'How many standard deviations a value is above (+) or below (−) the mean: z = (value − mean) / SD.', 'statistics', 0),
  ('sampling-distribution', 'sampling distribution', '["sampling distributions"]', 'The distribution of a statistic (like x̄) over many samples of the same size.', 'statistics', 0),
  ('standard-error', 'standard error', '[]', 'The standard deviation of a sampling distribution. For x̄ it is σ/√n.', 'statistics', 0),
  ('probability', 'probability', '["probabilities"]', 'How likely something is, from 0 (never) to 1 (always).', 'statistics', 0),
  ('proportion', 'proportion', '["proportions"]', 'The fraction of a group with some feature, written as a decimal between 0 and 1.', 'statistics', 0),
  ('percentile', 'percentile', '["percentiles"]', 'The value with that percent of the data at or below it. The 90th percentile is above 90% of the data.', 'statistics', 0);
