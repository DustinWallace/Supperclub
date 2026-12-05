import { useState, type FormEvent } from "react";
import { useApp } from "../context/AppState";

export function HouseholdPanel() {
  const { household, email } = useApp();
  const [copied, setCopied] = useState(false);
  if (!household) return null;

  const membership = household.membership;

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await household?.create(String(data.get("name") ?? ""));
  }

  async function copyLink() {
    if (!household?.inviteUrl) return;
    try {
      await navigator.clipboard.writeText(household.inviteUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="nutrition-panel household-panel" aria-labelledby="household-heading">
      <h2 id="household-heading">Household</h2>
      {membership ? (
        <>
          <p>
            You are in {membership.name}. Everyone here shares the weekly meal plan, the grocery list (including
            checked items, things you already have, and extras), and imported recipes. Your nutrition log, preferred
            store, favorites, and account stay private.
          </p>
          <ul className="household-members">
            {membership.members.map((member) => (
              <li key={member.userId}>
                <span>
                  {member.email || "Member"}
                  {member.role === "owner" ? " (owner)" : ""}
                  {member.email === email ? " — you" : ""}
                </span>
                {membership.role === "owner" && member.role !== "owner" ? (
                  <button className="btn" type="button" disabled={household.busy} onClick={() => void household.removeMember(member.userId)}>
                    Remove {member.email || "member"}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {membership.role === "owner" ? (
            <div className="tools">
              <button className="btn primary" type="button" disabled={household.busy} onClick={() => void household.createInvite()}>
                Create invite link
              </button>
              <button className="btn" type="button" disabled={household.busy} onClick={() => void household.revokeInvites()}>
                Revoke links
              </button>
            </div>
          ) : null}
          {household.inviteUrl ? (
            <label>
              Invite link
              <input className="household-link" type="url" readOnly value={household.inviteUrl} />
            </label>
          ) : null}
          {household.inviteUrl ? (
            <div className="tools">
              <button className="btn" type="button" onClick={() => void copyLink()}>
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
          ) : null}
          {/* TODO: email invites once the app has a way to send email. */}
          <p>
            Email invites are not available yet. The owner shares a link instead. A link works for one household, for 7
            days, and the owner can revoke it. Anyone with the link can join until then. The link is shown only once.
          </p>
          <p>
            If you leave, you keep a copy of the shared plan as your own. The others keep sharing.
            {membership.role === "owner" && membership.members.length > 1
              ? " If you are the owner and other people are still here, the person who joined first becomes the owner."
              : ""}
            {membership.role === "owner" && membership.members.length === 1 ? " If you are the last person, the household is deleted." : ""}
          </p>
          <div className="tools">
            <button className="btn" type="button" disabled={household.busy} onClick={() => void household.leave()}>
              Leave household
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            Share the weekly meal plan, the grocery list, and imported recipes with the people you cook with. Nutrition
            logs, your preferred store, favorites, and your account stay private.
          </p>
          <form onSubmit={onCreate}>
            <label>
              Household name
              <input name="name" required maxLength={80} defaultValue="Our household" />
            </label>
            <div className="tools">
              <button className="btn primary" type="submit" disabled={household.busy}>
                Create household
              </button>
            </div>
          </form>
          {/* TODO: email invites once the app has a way to send email. */}
          <p>Email invites are not available yet. After you create a household, you get a link to share.</p>
        </>
      )}
      <p role="status">{household.message}</p>
    </section>
  );
}
