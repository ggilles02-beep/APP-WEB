// Donne au programme Electron le nom, l'icône et les informations de version de Rivtek Gestion
// (barre des tâches, Gestionnaire des tâches, propriétés du fichier). Sans Wine : bibliothèque resedit.
//   node habiller-exe.cjs <exe> <icone.ico> <version>
const fs = require("node:fs");
const ResEdit = require("resedit");
const [exe, ico, version] = process.argv.slice(2);
const pe = ResEdit.NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(pe);
const icone = ResEdit.Data.IconFile.from(fs.readFileSync(ico));
const groupes = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const id = groupes.length ? groupes[0].id : 1;
const lang = groupes.length ? groupes[0].lang : 1033;
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, icone.icons.map((i) => i.data));
const [vi] = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
const v = version.split(".").map((n) => parseInt(n, 10) || 0);
while (v.length < 4) v.push(0);
vi.setFileVersion(...v);
vi.setProductVersion(...v);
for (const l of vi.getAllLanguagesForStringValues()) {
  vi.setStringValues(l, {
    FileDescription: "Rivtek Gestion",
    ProductName: "Rivtek Gestion",
    CompanyName: "Rivtek",
    LegalCopyright: "Rivtek",
    OriginalFilename: "Rivtek Gestion.exe",
    InternalName: "Rivtek Gestion",
    FileVersion: version,
    ProductVersion: version,
  });
}
vi.outputToResourceEntries(res.entries);
res.outputResource(pe);
fs.writeFileSync(exe, Buffer.from(pe.generate()));
console.log(`${exe} : nom, icône et version ${version} posés.`);
