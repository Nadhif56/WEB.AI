const PLAN_DETAILS = {
  free: { label: 'Gratis', imageGeneration: false, codingMode: false, workPlan: false },
  basic: { label: 'Basic', imageGeneration: false, codingMode: false, workPlan: true },
  pro: { label: 'Pro', imageGeneration: true, codingMode: true, workPlan: true },
  ultra: { label: 'Ultra', imageGeneration: true, codingMode: true, workPlan: true }
};

function normalizePlan(plan) {
  return Object.prototype.hasOwnProperty.call(PLAN_DETAILS, plan) ? plan : 'free';
}

function modelAllowed(plan, modelId, provider = 'gemini') {
  const model = String(modelId || '').toLowerCase();
  if (provider === 'groq') return Boolean(model);
  const tier = normalizePlan(plan);
  if (tier === 'ultra') return Boolean(model);
  if (tier === 'free') return /flash.*lite|lite.*flash/.test(model);
  if (tier === 'basic') return /flash|lite/.test(model);
  return /pro|flash/.test(model) && !/lite/.test(model);
}

function filterModels(plan, models, provider = 'gemini') {
  return models.filter((model) => modelAllowed(plan, model.id, provider));
}

function hasFeature(plan, feature) {
  const details = PLAN_DETAILS[normalizePlan(plan)];
  return Boolean(details[feature]);
}

function publicSubscription(record, { permanent = false } = {}) {
  const expiresAt = record?.expires_at || null;
  const remainingMilliseconds = expiresAt ? new Date(expiresAt).getTime() - Date.now() : 0;
  const plan = permanent || remainingMilliseconds > 0 ? normalizePlan(record?.plan) : 'free';
  const daysRemaining = remainingMilliseconds > 0
    ? Math.ceil(remainingMilliseconds / (24 * 60 * 60 * 1000))
    : 0;
  return {
    plan,
    label: PLAN_DETAILS[plan].label,
    expiresAt: remainingMilliseconds > 0 ? new Date(expiresAt).toISOString() : null,
    daysRemaining,
    permanentAccess: permanent,
    imageGeneration: PLAN_DETAILS[plan].imageGeneration,
    codingMode: PLAN_DETAILS[plan].codingMode,
    workPlan: PLAN_DETAILS[plan].workPlan
  };
}

module.exports = {
  PLAN_DETAILS,
  normalizePlan,
  modelAllowed,
  filterModels,
  hasFeature,
  publicSubscription
};
