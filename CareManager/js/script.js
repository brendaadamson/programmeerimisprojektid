
// Andmete laadimine brauseri mälust
let elanikud = JSON.parse(localStorage.getItem("elanikud")) || [];
let tootajad = JSON.parse(localStorage.getItem("tootajad")) || [];
let graafik = JSON.parse(localStorage.getItem("graafik")) || [];

// Kui elanike andmeid pole veel salvestatud,
// võtame alguses kasutusele HTML-is olevad näidisandmed.
if (localStorage.getItem("elanikud") === null) {
    const tabel = document.querySelector("#elanikud table");

    for (let i = 1; i < tabel.rows.length; i++) {
        const rida = tabel.rows[i];

        elanikud.push({
            nimi: rida.cells[0].textContent,
            tuba: rida.cells[1].textContent
        });
    }
}

// Andmete salvestamine
function salvestaAndmed() {
    localStorage.setItem("elanikud", JSON.stringify(elanikud));
    localStorage.setItem("tootajad", JSON.stringify(tootajad));
    localStorage.setItem("graafik", JSON.stringify(graafik));
}

// Tabeli rea loomine
function looLahter(rida, tekst) {
    const lahter = document.createElement("td");
    lahter.textContent = tekst;
    rida.appendChild(lahter);
}

// Kustutamisnupu loomine
function looKustutaNupp(rida, massiiv, indeks) {
    const lahter = document.createElement("td");
    const nupp = document.createElement("button");

    nupp.textContent = "Kustuta";
    nupp.type = "button";

    nupp.addEventListener("click", function () {
        massiiv.splice(indeks, 1);
        salvestaAndmed();
        kuvaAndmed();
    });

    lahter.appendChild(nupp);
    rida.appendChild(lahter);
}

// Andmete kuvamine tabelites
function kuvaAndmed() {
    const elanikeTabel = document.querySelector("#elanikud table");
    const tootajateTabel = document.getElementById("tootajaTabel");
    const graafikuTabel = document.getElementById("graafikTabel");

    while (elanikeTabel.rows.length > 1) elanikeTabel.deleteRow(1);
    while (tootajateTabel.rows.length > 1) tootajateTabel.deleteRow(1);
    while (graafikuTabel.rows.length > 1) graafikuTabel.deleteRow(1);

    elanikud.forEach(function (elanik, indeks) {
        const rida = elanikeTabel.insertRow();
        const nimeLahter = rida.insertCell();
        nimeLahter.textContent = elanik.nimi;
        nimeLahter.style.cursor = "pointer";
        nimeLahter.addEventListener("click", function () {
            document.getElementById("profiiliNimi").textContent = elanik.nimi;
            document.getElementById("profiiliTuba").textContent = "Tuba: " + elanik.tuba;
            document.getElementById("elanikuProfiil").hidden = false;
            document.getElementById("pohiVaade").hidden = true;
        });
        looLahter(rida, elanik.tuba);
        looLahter(rida, "Aktiivne");
        looKustutaNupp(rida, elanikud, indeks);
    });

    tootajad.forEach(function (tootaja, indeks) {
        const rida = tootajateTabel.insertRow();
        looLahter(rida, tootaja.nimi);
        looLahter(rida, tootaja.ametikoht);
        looKustutaNupp(rida, tootajad, indeks);
    });

    graafik.forEach(function (ulesanne, indeks) {
        const rida = graafikuTabel.insertRow();
        looLahter(rida, ulesanne.kuupaev);
        looLahter(rida, ulesanne.ulesanne);
        looLahter(rida, ulesanne.vastutaja);
        looKustutaNupp(rida, graafik, indeks);
    });
}

// Elaniku lisamine
const elanikForm = document.getElementById("elanikForm");

elanikForm.addEventListener("submit", function (event) {
    event.preventDefault();

    elanikud.push({
        nimi: document.getElementById("nimi").value,
        tuba: document.getElementById("tuba").value
    });

    salvestaAndmed();
    kuvaAndmed();
    elanikForm.reset();
});

// Töötaja lisamine
const tootajaForm = document.getElementById("tootajaForm");

tootajaForm.addEventListener("submit", function (event) {
    event.preventDefault();

    tootajad.push({
        nimi: document.getElementById("tootajaNimi").value,
        ametikoht: document.getElementById("ametikoht").value
    });

    salvestaAndmed();
    kuvaAndmed();
    tootajaForm.reset();
});

// Hooldusülesande lisamine
const graafikForm = document.getElementById("graafikForm");

graafikForm.addEventListener("submit", function (event) {
    event.preventDefault();

    graafik.push({
        kuupaev: document.getElementById("kuupaev").value,
        ulesanne: document.getElementById("ulesanne").value,
        vastutaja: document.getElementById("vastutaja").value
    });

    salvestaAndmed();
    kuvaAndmed();
    graafikForm.reset();
});

// Esmane kuvamine lehe avamisel
salvestaAndmed();
kuvaAndmed();
document.getElementById("sulgeProfiil").addEventListener("click", function () {
    document.getElementById("elanikuProfiil").hidden = true;
    document.getElementById("pohiVaade").hidden = false;
});