import { ProfileForm } from "@/components/ProfileForm";
import { DEFAULT_RULES } from "@/lib/rules";
import { rulesToForm } from "@/lib/rules-form";
import { requireUser } from "@/lib/session";

export default async function NewProfilePage() {
  const user = await requireUser();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">New weather alert</h1>
        <p className="text-slate-600">Describe it in your own words, or set the rules yourself.</p>
      </div>
      <ProfileForm
        units={user.units}
        initial={{ name: "", location: "", description: "", values: rulesToForm(DEFAULT_RULES, user.units) }}
      />
    </div>
  );
}
