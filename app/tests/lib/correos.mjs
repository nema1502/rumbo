import assert from "node:assert/strict";

/** Una importación de personas que ya confirmaron el correo en otro evento. No usa el transporte global. */
export async function confirmarLista(repo, runId) {
  const { sendGuarded, confirmRecipient } = await import("../../src/server/mailer.ts");
  for (const pass of await repo.listPassesByImportRun(runId)) {
    const { email } = await repo.getPersonById(pass.personId);
    let token;
    const transporte = { send: async (mail) => {
      token = mail.text.split("#")[1];
      return { id: "prueba", outcome: "sent" };
    } };
    assert.equal(await sendGuarded({ to: email, subject: "", text: "" }, "otro", pass.id, "es", transporte), "confirmation");
    assert.ok((await confirmRecipient(token)).matches(email));
  }
}
