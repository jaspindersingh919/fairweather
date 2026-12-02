import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { deleteProfile } from "@/app/actions/profiles";
import { getDb, schema } from "@/db";
import { ProfileForm } from "@/components/ProfileForm";
import { rulesToForm } from "@/lib/rules-form";
import { requireUser } from "@/lib/session";

const UUID = /^[0-9a-f-]{36}$/i;

export default async function EditProfilePage({ params }: PageProps<"/profiles/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [profile] = await getDb()
    .select()
    .from(schema.alertProfiles)
    .where(and(eq(schema.alertProfiles.id, id), eq(schema.alertProfiles.userId, user.id)));
  if (!profile) notFound();

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Edit “{profile.name}”</h1>
          <p className="text-slate-600">{profile.locationName}</p>
        </div>
        <form action={deleteProfile}>
          <input type="hidden" name="id" value={profile.id} />
          <button className="btn btn-danger">Delete alert</button>
        </form>
      </div>
      <ProfileForm
        units={user.units}
        initial={{
          id: profile.id,
          name: profile.name,
          location: profile.locationName,
          description: profile.description ?? "",
          values: rulesToForm(profile.rules, user.units),
        }}
      />
    </div>
  );
}
