import { createHmac, timingSafeEqual } from "node:crypto";
import {
  signedPlanSchema,
  validateLearningPlan,
  type LearningPlan,
  type SignedPlan,
} from "./learning-plan";

function signature(plan: LearningPlan, secret: string) {
  return createHmac("sha256", secret)
    .update("understand-learning-plan-v1\n" + JSON.stringify(plan))
    .digest("hex");
}
export function signPlan(value: unknown, secret: string): SignedPlan {
  const plan = validateLearningPlan(value);
  return { plan, signature: signature(plan, secret) };
}
export function verifyPlan(value: unknown, secret: string): LearningPlan {
  const signed = signedPlanSchema.parse(value);
  const plan = validateLearningPlan(signed.plan);
  if (
    !timingSafeEqual(
      Buffer.from(signed.signature, "hex"),
      Buffer.from(signature(plan, secret), "hex"),
    )
  )
    throw new Error(
      "This learning plan is no longer valid. Please start a new topic.",
    );
  return plan;
}
