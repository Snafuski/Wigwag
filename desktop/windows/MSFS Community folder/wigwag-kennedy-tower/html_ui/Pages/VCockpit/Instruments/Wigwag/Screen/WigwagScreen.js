// One screen of the Kennedy Tower cab. Wigwag, on this same computer, draws the display; this shows it and sends back what the mouse does on it.
var WIGWAG = "http://127.0.0.1:8043";
class WigwagScreen extends BaseInstrument {
    get templateID() { return "WIGWAG_SCREEN"; }
    get isInteractive() { return true; }
    connectedCallback() {
        super.connectedCallback();
        var self = this, q = function (i) { return document.getElementById(i); };
        this.screen = "asdex"; this.front = q("WwA"); this.back = q("WwB"); this.note = q("WwNote"); this.busy = 0; this.n = 0; this.good = 0; this.down = false; this.moved = 0;
        [this.front, this.back].forEach(function (im) {
            im.onload = function () { if (im !== self.back || !im.naturalWidth) return; im.style.visibility = "visible"; self.front.style.visibility = "hidden"; self.back = self.front; self.front = im; self.busy = 0; self.good = Date.now(); self.note.style.display = "none"; };
            im.onerror = function () { self.busy = 0; };
        });
        var top = q("WwTop"), send = function (t, e, d) {
            var r = top.getBoundingClientRect(), x = (e.clientX - r.left) / (r.width || 1640), y = (e.clientY - r.top) / (r.height || 1000), h = new XMLHttpRequest();
            try { h.open("POST", WIGWAG + "/mouse"); h.setRequestHeader("content-type", "application/json"); h.setRequestHeader("x-wigwag", "1"); h.send(JSON.stringify({ id: self.screen, t: t, x: x, y: y, b: e.button || 0, d: d || 0 })); } catch (err) { }
        };
        top.addEventListener("mousedown", function (e) { self.down = true; send("down", e); });
        top.addEventListener("mouseup", function (e) { self.down = false; send("up", e); });
        top.addEventListener("mousemove", function (e) { var now = Date.now(); if (!self.down || now - self.moved < 60) return; self.moved = now; send("move", e); });
        top.addEventListener("wheel", function (e) { send("wheel", e, e.deltaY || (e.wheelDelta ? -e.wheelDelta : 0)); });
        this.clock = setInterval(function () { self.next(); }, 200);
    }
    next() {
        var now = Date.now(); if (this.busy && now - this.busy < 3000) return; this.busy = now; this.back.src = WIGWAG + "/screen/" + this.screen + "?" + (++this.n);
        if (now - this.good > 6000) { this.front.style.visibility = this.back.style.visibility = "hidden"; this.note.style.display = "block"; }
    }
    disconnectedCallback() { clearInterval(this.clock); super.disconnectedCallback(); }
}
registerInstrument("wigwag-screen", WigwagScreen);
