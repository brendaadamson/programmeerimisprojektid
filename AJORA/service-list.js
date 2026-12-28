// Ilusalongi teenuste põhi, mille omanik saab lisada lehel Seaded → Teenused.
// Kestused on esialgsed hinnangud (v.a massaažid, mille kestus on nimes). Hinnad määrab omanik.
export const serviceGroups = [
  ['Küüned', [
    ['Geelküünte paigaldus', 120, '', true], ['Geelküünte hooldus', 90, '', true], ['Geellakk', 60, '', true],
    ['Spa maniküür', 60], ['Kiirmaniküür', 30], ['Ühe küüne parandus', 15]
  ]],
  ['Pediküür', [
    ['Klassikaline pediküür', 60], ['Klassikaline pediküür geellakiga', 90], ['Kuiv pediküür', 60], ['Kuiv pediküür geellakiga', 90],
    ['Spa pediküür', 75], ['Spa pediküür geellakiga', 105], ['Varvaste geellakkimine', 45], ['Varvaste geellakkimine prantsuse maniküüriga', 60], ['Jalamassaaž', 30]
  ]],
  ['Ripsmed ja kulmud', [
    ['Ripsmete värvimine', 20], ['Kulmude värvimine ja modelleerimine', 30], ['Ripsmete ja kulmude värvimine + kulmude modelleerimine', 45],
    ['UV/LED klassikaliste ripsmepikenduste paigaldus', 120], ['UV/LED klassikaliste ripsmepikenduste hooldus', 75],
    ['UV/LED hübriidripsmepikenduste paigaldus', 135], ['UV/LED hübriidripsmepikenduste hooldus', 90],
    ['UV/LED volüümripsmepikenduste paigaldus', 150], ['UV/LED volüümripsmepikenduste hooldus', 90],
    ['Ripsmepikenduste eemaldus', 30], ['Ripsmete lamineerimine', 60, 'Lash lift + värvimine'], ['Kulmude lamineerimine', 45], ['Kulmude modelleerimine', 20]
  ]],
  ['Depilatsioon', [['Depilatsioon: ülahuul/lõug', 15], ['Depilatsioon', 30]]],
  ['Massaaž', [
    ['Klassikaline massaaž 30 min', 30, 'Situatsioonipõhine kombineeritud massaaž'], ['Klassikaline massaaž 60 min', 60, 'Situatsioonipõhine kombineeritud massaaž'], ['Klassikaline massaaž 90 min', 90, 'Situatsioonipõhine kombineeritud massaaž'],
    ['Õlavöötme piirkonna massaaž 30 min', 30], ['Õlavöötme piirkonna massaaž 60 min', 60],
    ['Lõõgastav aroomimassaaž tervele kehale 60 min', 60], ['Lõõgastav aroomimassaaž tervele kehale 90 min', 90],
    ['Spordimassaaž', 60], ['Näo- ja kaelapiirkonna massaaž', 45], ['Lõõgastav jalamassaaž', 30],
    ['Massaaž lastele ja noortele 30 min', 30], ['Massaaž lastele ja noortele 40 min', 40], ['Kinesioteipimine', 30]
  ]],
  ['Kehahooldus', [['Parafiinihooldus kätele', 30], ['Parafiinihooldus jalgadele', 30]]],
  ['Näohooldus', [['Näomassaaž koorimisega', 45]]]
];
export const frenchAddon = ['Prantsuse maniküür', 15];
