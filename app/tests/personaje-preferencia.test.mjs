import test from "node:test";
import assert from "node:assert/strict";
import { componente } from "./lib/componente.mjs";

test("la cuenta no usa el personaje del celular; una credencial solo lo propone al editar", async t => {
  const values = new Map([["rumbo.character","112322"]]);
  const sent = [];
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable:true, value:{
    getItem:k=>values.get(k), setItem:(k,v)=>values.set(k,v), removeItem:k=>values.delete(k),
  }});
  t.after(()=>previous ? Object.defineProperty(globalThis,"localStorage",previous) : delete globalThis.localStorage);
  t.mock.method(globalThis,"fetch",async (url, opts)=>{
    sent.push([url, JSON.parse(opts.body)]);
    return {ok:sent.length !== 2};
  });
  const panel = props => {
    const {render} = componente("components/pass/EditCharacter.tsx",{
      "next/navigation": {useRouter:()=>({refresh(){}})},
      "./CharacterPicker.tsx": {CharacterPicker:"picker"},
    });
    render("EditCharacter",props);
    return render("EditCharacter",props).props;
  };
  const account = panel({seed:"Ana",lang:"es",code:null});
  assert.equal(account.code,null);
  await account.onSave(null);
  assert.deepEqual(sent, []);
  await panel({seed:"Ana",lang:"es",code:"123412"}).onSave("123412");
  assert.deepEqual(sent, []);
  await account.onSave("123412");
  assert.equal(values.get("rumbo.character"),"112322");
  const pass = {seed:"B",lang:"en",passId:"p",accessKey:"test",code:null};
  const guest = panel(pass);
  assert.equal(guest.code,"112322");
  assert.equal(panel({...pass,code:"100000"}).code,"100000");
  await assert.rejects(guest.onSave("123400"));
  assert.equal(values.get("rumbo.character"),"112322");
  await guest.onSave("123400");
  assert.equal(values.get("rumbo.character"),"123400");
  await guest.onSave(null);
  assert.equal(values.has("rumbo.character"),false);
  assert.deepEqual(sent.map(([url,body])=>{assert.equal(url,"/api/personaje");return body}),[
    {code:"123412"}, ...["123400","123400",null].map(code=>({passId:"p",key:"test",code})),
  ]);
});
