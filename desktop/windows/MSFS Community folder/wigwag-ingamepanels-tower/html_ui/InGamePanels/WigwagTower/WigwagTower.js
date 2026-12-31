// The Wigwag panel: it only shows what Wigwag, on this same computer, says and passes on which button was pressed.
var WIGWAG = "http://127.0.0.1:8043";
class IngamePanelWigwagTower extends TemplateElement {
    connectedCallback() {
        super.connectedCallback();
        var self = this;
        this.addEventListener("click", function (e) { var b = e.target; while (b && b !== self && !(b.getAttribute && b.getAttribute("data-k"))) b = b.parentNode; if (b && b !== self && b.getAttribute) self.send(b.getAttribute("data-k"), b.getAttribute("data-v") || ""); });
        this.timer = setInterval(function () { self.ask(); }, 1000); this.ask();
    }
    disconnectedCallback() { super.disconnectedCallback(); clearInterval(this.timer); }
    ask() { var self = this, x = new XMLHttpRequest(); x.timeout = 900; x.onload = function () { var s = null; try { s = JSON.parse(x.responseText); } catch (e) { } self.show(s); }; x.onerror = x.ontimeout = function () { self.show(null); }; try { x.open("GET", WIGWAG + "/state"); x.send(); } catch (e) { this.show(null); } }
    send(k, v) { var x = new XMLHttpRequest(); try { x.open("POST", WIGWAG + "/do"); x.setRequestHeader("content-type", "application/json"); x.setRequestHeader("x-wigwag", "1"); x.send(JSON.stringify({ k: k, v: v })); } catch (e) { } }
    show(s) {
        var q = function (i) { return document.getElementById(i); }, set = function (i, t) { var e = q(i); if (e && e.textContent !== t) e.textContent = t; }, up = !!s && !s.waiting, inCab = up && s.cab === "msfs", v = up && s.view;
        set("wwState", !up ? "Wigwag is not running on this computer. Start it, then come back here." : (s.airport || "") + (s.joined ? ", joined to another controller" : "") + ". " + (s.planes && v ? (v.state === "running" ? v.shown + " of " + v.wanted + " aircraft shown." : v.why || "Connecting to the sim.") : "Aircraft are not shown yet."));
        set("wwWx", up && s.wind ? "Information " + (s.atis || "-") + ", wind " + s.wind + ", altimeter " + s.alt : ""); set("wwEnter", inCab ? "Back to the cab" : "Enter the tower"); set("wwPlanes", up && s.planes ? "Take the aircraft away" : "Show aircraft only");
        q("wwEnter").className = q("wwPlanes").className = up ? "" : "off"; q("wwIn").className = inCab ? "show" : "";
    }
}
window.customElements.define("ingamepanel-wigwag-tower", IngamePanelWigwagTower);
checkAutoload();
