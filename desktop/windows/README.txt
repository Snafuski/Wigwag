Wigwag for Windows (1 Jan 2027)
A ground and tower simulator. It was called Rampage, and ASDE-X JFK before that: your settings carry over.

The installer and the updater were tried in a stand-in for Windows, not on a real Windows PC yet. If something
does not work, see "If something is wrong" below.

Needs: Windows 10 (version 1803 or later) or Windows 11, 64 bit; about 520 MB of downloads; about 1.5 GB of
free disk space.

Install it (the easy way)
  Run Wigwag-Setup.exe, from the same page as this kit. It downloads the rest, puts Wigwag in a folder of its own and adds it
  to the Start menu and the desktop. It needs no administrator rights. It is not signed, so Windows may say that it does not
  know the publisher: choose More info, then Run anyway. If a download is cut off, run it again and it carries on from there.
  Run it again at any time to repair Wigwag: your settings stay. To remove Wigwag, use Windows' Settings, Apps.
  The two Flight Simulator questions can be changed later under Simulation, Session.

New versions
  Wigwag asks GitHub for its list of releases a few seconds after it opens. Nothing about you or your session is sent.
  If there is a newer one, a notice says so in the corner. Later puts it away until the next time.
  Update and restart downloads it (about 5 MB), checks it against the checksum GitHub gives, puts it in place and opens Wigwag
  again. That ends your session, so finish first. If anything goes wrong, the version you have stays. About has the same
  button, one to check right away, and a box to turn the check off. Now and then a version needs a new app shell: then the
  notice opens the download page instead, and you run its Wigwag-Setup.exe.

Build it yourself (instead of the installer)
  1. Unzip the whole kit somewhere (right click the zip, Extract All).
  2. In the unzipped folder, double click build-windows.cmd. Windows may warn that the file came from the
     internet: choose More info, then Run anyway.
  3. When it says Done, the program is in the "Wigwag" folder there: open it and run "Wigwag.exe".
     The first start unpacks the voices, which takes about a minute; the scope works meanwhile.
  To update by hand: close Wigwag, then copy the new kit's "app" folder over "Wigwag\resources\app"
  and choose Replace. Do not delete the old "app" folder first.
  To move it, move the whole "Wigwag" folder. The program is not signed, so Windows may show the same
  warning the first time it starts.

What the script does
  It downloads the app shell (Electron), the speech engine (sherpa-onnx) and the Kokoro voice model that vice
  also uses, checks each against a checksum, and puts them together with the simulator in the "Wigwag"
  folder. Nothing is installed outside this folder, apart from the unpacked voices and your settings, which
  the program keeps under %APPDATA%\Wigwag (or the Rampage or ASDE-X JFK folder there, if you had an earlier version).

Airports
  Each airport is a folder of files, the way vice does it. Kennedy is the first one. Simulation, Session has the Airport
  list; choose another one and press Open. "Open the airports folder" there opens your own folder: put an airport's folder in
  it and it shows in the list the next time the app starts. Updates never touch your folder. A file in it is used in place
  of the app's file of the same name. app/airports/README.txt explains every file. The Airport list is greyed out while
  there is only one. Under it, "Use the MSFS version of this airport" gives Kennedy as the iniBuilds scenery has it. It is off
  unless you tick it and press Open the MSFS version.

Toolbar
  A thin bar of icons along the top, laid out like vice's. Hover over one for its name. From the left:
  pause, advance 15 seconds, simulation, settings, keyboard and commands, messages, flight strips,
  Information Display System, Tower Display Workstation.
  On the right: about, full screen. Each opens a small window you can drag.
  Everything there is to set is in two windows, each with tabs:
  Simulation: Traffic (runways, rates or that day's real flights, manual or automatic launching, pushbacks, speed,
  and vice's departures), Date & weather (the clock, ATIS and METAR), Realism (what the crews do, tows, operations
  vehicles), Session (start fresh, change the airport, connect to vice, other controllers or MSFS) and Info (the
  controllers and the airport).
  Settings: Speaking (recognition, the talk key, the microphone), Pilot voices, and Display (taxiway names, gate
  numbers, the taxi charts, the stand editor, Show DCB, the radar's colours), and Discord.
  A change counts at once. Only "Start fresh" clears the traffic.
  It always starts paused, with no aircraft, and so does "Start fresh". Set it up, then press play: the first aircraft
  come then, on the runways, date and rates you chose. Joined to vice, vice sets the pause.

Flight strips
  One board with a bay for the ramp and clearance, taxi, EDCT hold, and each runway in use. Each aircraft's strip
  appears by itself and moves on as the aircraft does. A strip is taken away when its aircraft has gone.
  Drag a strip to put the bay in the order you want, or into another bay. Click any field to write in it: Enter keeps
  it, Tab goes to the next one, Esc leaves it as it was. An EDCT written on a strip moves it to EDCT hold.
  With pushbacks set to By flight strip (at the foot of the board, or under Simulation, Traffic) a departure waits at
  its gate until you drag its strip on to Taxi.
  A strip does not show what its aircraft is doing; the only thing it counts by itself is the time to its EDCT.
  Joined to vice, strips carry vice's beacon code, strip number, route and times, and an arrival's strip
  appears when it is less than 20 minutes out.

Weather
  Joined to vice, the ATIS code is the session's. vice 0.15.6 no longer sends the METAR: each vice reads it
  from the METAR archive that comes with it, by the session's time. This app carries the same archive for
  Kennedy, La Guardia, Newark and Farmingdale (to 26 December 2026) and reads it the same way, so you and
  the approach controller see the same report.
  Standalone, the app uses the real current METARs for Kennedy, La Guardia, Newark and Farmingdale. It asks
  swim.vncrcc.org for them once every five minutes (weather only: no traffic is read from it) and not at
  all while you are joined to vice. It asks for the D-ATIS broadcasts the same way, so the ATIS codes for
  Kennedy, La Guardia and Newark are the real ones; if a broadcast cannot be read the code is the app's
  own and Simulation, Date & weather says so. The wind is the real one, so pick runways that suit it. If the report
  cannot be had for 20 minutes the app makes one up, with the wind down the landing runway, and the
  same place says why, and has the switch.

Information Display System (IDS)
  The tower's information panel, laid out after photographs of a real one. The clock, METAR, ATIS code and
  time, runways in use, closed runways, RVR, wind, altimeter, sunrise and sunset fill in by themselves.
  Joined to vice it also shows the ATIS code and altimeter for La Guardia, Newark and Farmingdale.
  Double click a text box (field conditions, departure headings, taxiway closure, free form text, flow
  control, equipment out of service, ground stops) to write in it. What you write stays on this computer.
  Departure Headings fills in by itself from vice's Kennedy procedures: one column for each departure
  runway in use, with the SID, the heading for each group of exits and the climb altitude. vice has none
  for 31R, 22L and 4R, so those follow the FAA departure charts, which treat each pair alike. Write in the
  box to replace it; clear the box to get the automatic table back.

Tower Display Workstation (TDW)
  The STARS radar display in the tower, for traffic on approach and final. Joined to vice it shows every track in the session:
  Kennedy traffic with full data blocks, other traffic with altitude and speed, and aircraft with no flight
  plan with beacon code and altitude. Standalone it shows this sim's own airborne aircraft.
  Click RANGE, RR, LDR DIR, LDR or CHAR SIZE, turn the wheel, then click it again. The numbered buttons
  switch maps: 620 JFKMAP and 611 JILS13L are the tower's own maps; the others are the TRACON's Kennedy
  maps, the Class B and the coast. PLACE CNTR then a click moves the centre; OFF CNTR puts it back.
  Weather: WX1 to WX6 show or hide each of the six weather levels; AVL on a button means there is weather
  at that level. The radar picture is the vice session's, asked for through your vice server the same way
  vice's own radar scope gets it, so it needs a vice session and a server that can reach vice's weather.
  Simulation, Date & weather says whether a picture arrived. Standalone there is no weather.
  Settings, Display chooses the colours: the FAA standard palette (HF-STD-010A) or the older STARS colours.
  Drag to pan. Drag the grip in the bottom right corner to resize the window; the size is remembered.
  It is a display only: no commands or handoffs.
  The maps come from the map pack that ships with vice.

Traffic calls and wake turbulence (the same commands and answers as vice)
  DAL123 TRAFFIC/10/2/15   traffic, ten o'clock, two miles, 1,500. Altitude in hundreds of feet; +10 or -5 for above
                           or below the aircraft; UNK for unknown. The pilot answers "traffic in sight", "looking" or
                           "we're in IMC" from the weather and where the traffic really is, and one who is looking
                           calls when it comes into sight.
  DAL123 TRAFFIC           "do you have the traffic?"
  DAL123 TRAFFIC/NOMORE    "traffic no factor"
  DAL123 TRAFFIC/INSIGHT   the traffic has you in sight and will maintain visual separation
  DAL123 VISSEP            "maintain visual separation"        DAL123 APPROVED   approves the pilot's offer to
  DAL123 CWT               "caution wake turbulence"
  Spoken: "Delta 123, traffic, twelve o'clock, three miles, heavy Boeing triple seven, one thousand" and "caution wake
  turbulence" are understood, also together with a clearance; the pilot reads it all back in one transmission.

Weather and aircraft
  The METAR in use slightly changes how aircraft perform. On a wet runway they need a little more room to stop, in snow
  or ice more again, and crews taxi slower. A hot day makes the takeoff roll longer and a cold one shorter, and a strong
  wind on the nose slows an arrival over the ground.

  Turning onto final: arrivals to 31L, 31R, 4L and 4R come in on a base leg and join the final at different
  distances and angles, as at the real Kennedy. Each type has its own final approach speed, and crews slow to it
  early or late, so the gaps on final open and close. In poor weather they join at least eight miles out.
  13L is flown on the RNAV approach round the curve; below 3 miles or a 1,000 ft ceiling it is the ILS
  as charted: up from the south by KMCHI and BUZON to TELEX, where the final begins, and its own missed approach. The other runways are flown as before, with the new speeds.
  Crews report braking action only when the weather warrants it: heavy rain, snow, ice pellets or freezing rain. The first
  one down reports it, then about one in five, or anyone you ask. The IDS then shows BRAKING ACTION ADVISORIES, and
  each report is an IDS message. "Braking action medium, reported by a Boeing 737" is understood.

Ground stops, ground delay programs, metering and call for release
  Two or so an hour come by themselves between 6 in the morning and 11 at night local. Simulation, Realism, Departure flow
  turns that off. The IDS shows them on the panel, with a message, and on the Releases page.
  A ground stop is for one airport, with a reason and an end; it may be extended. The ramp keeps flights that are still at
  the gate ("Let it push", on a right click on the strip, goes over that); the ones already out you hold.
  Holding one yourself: "hold push", "do not push", "hold position", "gate hold in effect" or "ground stop in effect" keeps a
  flight at its gate, also one its ramp pushes. It goes after "released for departure" or "push approved", or 25 minutes before
  its wheels up time if you gave it one. "Hold for release, expect three zero minute departure delay" only tells the crew.
  A ground delay program or metering gives each flight to that airport its EDCT. It goes on the flight strip by itself, and in
  the releases, and the strip goes to EDCT hold. The ramp keeps a flight that is still at the gate until 25 minutes before its
  time. Tell the crew: "your EDCT is 1805". Write another time on the strip to change it, or clear it to let the flight go
  without one. If it misses its time, it gets a new one.
  Call for release: a center wants to be asked before a flight goes to certain airports or over certain fixes. Press Call on
  the flight's line under Releases, preferably once it is taxiing, and the center gives a time, which goes on the strip too. Tell the crew: "released for
  departure at 0145". It is good from two minutes before to one after; if it misses that, call again.
  Add your own on the same page (BOS, or a fix such as WHITE) and end any of them there. The reasons are made up; they are
  not the real weather at those airports. Joined to vice none come by themselves.

Emergencies
  Simulation, Realism. They work as in vice: a rate, from never (as it comes) to 20 an hour, or pick a kind and press
  Start it. There are 16 kinds, such as an engine fire, gear that will not extend, minimum fuel, a bird strike or a sick
  passenger. Most come in stages: the crew tells you, levels off or leaves the final, holds near the airport while it runs
  its checklist, and comes back to land. An IDS message says who, what, which runway and whether it wants equipment out.
  Send a departure that is coming back to departure as usual; it checks in again on final. One that has declared an
  emergency lands even without a clearance, unless something is on the runway.
  There are none while you are joined to vice, which has its own.

Fire trucks and ambulances
  Kennedy's fire trucks are RESCUE1 to RESCUE4 at the main station, beside taxiway B, and RESCUE5 to RESCUE7 at the
  station by the 22R end. They come out when an emergency asks for equipment: three from the nearer station, or all
  seven for a serious one. You can also send them, send the rest or stand them down on the Emergency page of the IDS,
  which lists every emergency with its trucks and medics.
  They wait short of the landing runway near the touchdown end. Only the lead talks, and one answer covers them all:
  RESCUE1 ON 31R      "Rescue one, proceed on runway three one right" (or "follow the aircraft down the runway"). They
                      wait until it has landed and gone by, then follow it down. A go-around takes the clearance back.
  RESCUE1 X 4L        "cross runway four left": they all cross together.
  RESCUE1 HS 31R, HP, C, CV B A, HOME    hold short, hold position, continue, proceed via, "return to the station".
  After a serious one (fire, smoke, hydraulics, gear, a burst pipe) the aircraft stops on the runway and will not taxi.
  The trucks park round it, check it and tell you it is safe to taxi, or that it needs a tug and how long the runway is
  blocked. Then they follow it to the gate. For the others they fall in behind the aircraft and follow it to the gate.
  A sick passenger gets an ambulance (MEDIC1) at the gate and no fire trucks. It keeps to the service roads, is not on
  the scope except where it crosses a taxiway, without a label, and asks you before it crosses. A taxiing departure
  asks to go back to the gate.

More instructions from FAA Order JO 7110.65
  DAL123 C          to an arrival on final: "continue" ("runway 31 right, continue, traffic holding in position")
  DAL123 EX J       "turn left at Juliet", "if able, turn right on Victor": the exit to take off the landing runway
  DAL123 RWY 31L    "change to runway 31 left": a sidestep to the parallel, with more than three miles to run
  DAL123 CTC        "cancel takeoff clearance"; early in the roll the aircraft stops on the runway
  DAL123 HP WAKE    "hold for wake turbulence"; to an aircraft lined up, HP is "continue holding"
  DAL123 EXP        "without delay", after a taxi or crossing instruction
  DAL123 RBH        "read back hold instructions"
  DAL123 S150       "reduce speed to 150", to an arrival on final. It holds the speed to five miles from the runway, then slows to its
                    final approach speed. S170/U6 is "maintain 170 until six mile final"
  DAL123 SMIN       "slow to final approach speed"; SMAX maximum forward speed, SPRES present speed, S resume normal speed,
                    SS "say airspeed"
  DAL123 REL 0145   "released for departure at 0145"; REL by itself, "released". "Your flow time is 0145" is an EDCT
  DAL123 BRAKE      "report braking action", "how was the braking?"
  DAL123 SOULS      "say souls on board and fuel remaining"; NATURE "say the nature of the emergency"; EMQ "are you
                    declaring an emergency?"
  DAL12 AAL34 X 22R several aircraft in one transmission: "Delta 12, American 34, cross runway 22 right". Each answers in turn
  A departure left on the tower frequency asks whether it should go to departure: "contact departure" or "affirmative".
  Everything in one transmission is read back in one transmission. The A380 is "super".

At the gate
  An arrival turns its transponder off a minute or so after it parks: the data tag goes and the target stays, as a
  diamond. On your own (no vice link) it signs on again as a new flight of the same airline when its turnaround is done,
  30 to 40 minutes for a narrow body or a regional jet and about an hour and a half for a heavy, then calls for its
  push. Other departures first show at their gate as a diamond two to five minutes before the data tag comes up. With
  a vice link, a departure from vice takes over a parked aircraft of its airline that has had its turnaround.
  After a push that ramp control handles, the aircraft taxis to the edge of the ramp by itself and calls you as it
  comes up to the taxiway, sometimes early and sometimes only once it has stopped: "Kennedy Ground, Delta 123,
  Terminal 4 ramp, approaching Alpha, ready to taxi." Cleared before it gets there, it keeps rolling; otherwise it
  holds short of the taxiway. Freighters (FedEx, UPS, Air Transport, Abex, Giant, Connie and others, about one
  movement in twenty) use the FedEx, UPS and cargo ramps north of the field, at the places those carriers park. A landing freighter takes the exit from which
  the way to its ramp crosses the fewest runways.

Gates
  Crews do not call you about their gate. It is in block 10 of the arrival's flight strip, on amber while something is
  still standing on it. If it is still taken as the arrival nears the ramp, ramp gives it another one and the strip changes.
  Ramp lets an arrival in as soon as it can be on its stand, or past, before an aircraft that is pushing or coming out gets in its way.
  Terminal 4's arrivals come in at A10, A11 or A12, and those for gates 3, 5, 7, 7A, 7B, 9 to 12 and 14 to 16 at A8, unless you say
  otherwise. One that has gone by A8 already comes in at A10.

Windows on another screen
  The arrow button in a window's title bar moves it into a window of its own that you can put on a second screen. The
  same button puts it back.

Off the runway
  Departures fly the published procedure, as vice does: the Kennedy Five heading for their exit (runway 4: climbing
  right turn 099), and off the 31s runway heading to 520 ft, then a climbing left turn direct SKORR and on to CESID and
  YNKEE or METSS and RNGRR. A go-around flies to the far end of the runway, turns to the runway's go-around heading
  and climbs to 3,000, as in vice. With no vice link the sim plays the approach controller: downwind five miles off
  the final, base where there is room in the sequence, back on the final nine or ten miles out, where it calls again.
  The Kennedy Five's named climbs are flown when you assign one, and by a departure with no SID: CLIMB BREEZY or CLIMB
  CANARSIE off the 31s (left turn direct Canarsie, then the 223 or the 176 radial), CLIMB IDLEWILD off 31L (right turn
  heading 090, 2,000 ft), CLIMB GATEWAY off the 22s (the Kennedy 232 radial, then left heading 219). By voice: "fly
  the Canarsie climb". CLIMB SID puts it back on its own procedure. A departure with a SID is not moved to a climb by
  itself.

If you have to repeat yourself
  Hold the talk key for as long as you speak. You can drag strips and click in any of the program's windows meanwhile:
  that used to end the transmission there.
  Settings, Speaking, "Copy the speech log": what was heard and what was understood for the last 300 transmissions. A pilot who
  hears an instruction that cannot be carried out now says "unable" where there was silence before.

Holding short
  A departure says nothing when it gets to its runway, as on the real frequency: you call it. Its strip goes to the
  runway's bay and says SHORT. Told to contact tower (not to monitor it), it checks in once. One that has to cross a
  runway still calls for that.
  An aircraft holds short with its nose at the painted holding position marking and rolls the last of the way at a
  crawl; a few crews stop a little short of it. The target then stands about 270 ft from the runway edge for a narrow
  body and about 310 ft for a heavy, which is where two weeks of real Kennedy traffic stood. The hold bars on the
  scope are drawn at the runway edge, so the target sits back from them.

Vehicles
  OPS1 to OPS4 are Port Authority operations vehicles, shown with the five sided vehicle symbol. OPS1 and OPS2 patrol
  taxiways A and B with the flow (A clockwise, B the other way); OPS3 and OPS4 work the east side. They give way to
  aircraft without calling. When an aircraft is coming onto or across the taxiway ahead, or is being pushed back
  nearby, the vehicle stops where it is, far enough back for the wing to clear, and waits. When an aircraft comes up
  behind it, it drives on and leaves that aircraft's route at the next junction. It stays on the pavement for all of
  this; it only leaves it when it is shut in between two aircraft, or to park. Between runs
  it goes to the operations base off taxiway Q at Q3, where Kennedy's own vehicles start and end theirs, and is off the
  scope while it is there.
  Most of each run is along the airport's vehicle service roads, which are not drawn (as on the real display, the
  target seems to leave the pavement); there two vehicles pass each other. The rest of the time they are out on the
  taxiways.
  A vehicle that wants to cross a runway holds short and calls: "Kennedy Tower, OPS2, holding short runway 4L, request
  to cross." Answer as for an aircraft: OPS2 X 4L, or say "Ops two, cross runway four left". It reports clear of the
  runway. HP holds it where it is and C lets it go on; it takes nothing else. Left without an answer for about three
  minutes it cancels the request and stays on its side. The unnamed targets on the ramps are other vehicles.

Closed taxiways
  Nothing is closed when the sim starts. Draw a closed area over a taxiway or taxilane (TEMP DATA) and pilots stop using
  it: their own routes go round it, and a clearance over it gets "unable, taxiway ... is closed". Delete the area and it
  is open again; hiding it does not reopen it. A restricted area changes nothing. An aircraft already cleared over the
  area keeps its route until you amend it, a stand the area cuts off is out of use, and vehicles are not held to it.
  What is drawn stays through a restart of the scenario; store an area as a preset to have it again another day.

The map
  Taxiways and runways are traced from the FAA airport diagram and the ramps from the terminal charts. The taxi lines
  are then set on the paths real aircraft take, measured from two weeks of public position reports. Those reports
  are used for the lines only: no traffic from them is in the sim.

Stand editor
  Settings, Display, Edit stands and pushbacks. Click a stand on the map, then change its number, the way the nose
  points when parked, where the push ends and the way the nose points after the push. Changes stay on this
  computer. Save to a file and send it to the other person, who uses Load a file, so both scopes match.

Discord
  Settings, Discord: shows the airport, your positions, the runways in use and how long you have been on, on your Discord
  profile. Off until you tick the box. The Discord desktop app has to be running;
  Wigwag talks only to it. The name and picture people see are set at discord.com/developers/applications, by whoever made
  the ID: the picture is the one named wigwag under Rich Presence, Art Assets.

Voices
  Settings, Pilot voices: on or off, readback speed (1.5 is vice's default), volume, and the shortest and longest pause
  before a pilot answers. Voices run on this
  computer, with no internet needed after the build. Each aircraft keeps one voice. Voices are skipped while
  the sim runs faster than 2X.
  Airline radio names follow FAA Order JO 7340.2. The ones the voice would mispronounce, such as Lufthansa or Qantas, are spelled for it as they sound.

Speaking to pilots
  You do not have to use exact phraseology: the app goes by what the words sound like as well as how they
  were written down, skips words it does not need, and reads "cleared" by where the aircraft is. A taxi
  instruction can carry its hold short or crossing in the same transmission. One voice is on the frequency at a
  time: nobody starts while you are transmitting, and the pilot you spoke to answers before anyone else calls.
  What asks nothing of the pilot is treated as vice treats it. A greeting, an acknowledgment or a sign off
  ("roger", "thank you", "good day"), "radar contact", the altimeter and the wind get no answer. Other
  information ("expect runway 31 left", "number two", a traffic call, "caution wake turbulence") gets "roger".
  "Information Quebec is current", "standby", "are you with me", "say aircraft type" and "say callsign" are
  answered. The same by keyboard: ROGER, ATIS Q, STBY, UP, SAC, CALLSIGN.
  "Say parking" (keyboard: PARKING) has the pilot give the terminal, and the gate once there is one.
  Settings, Speaking. The first time, press Download the recognition model (482 MB, once, from the
  sherpa-onnx releases on GitHub; it is checked against its checksum). If nothing is heard, check Windows Settings,
  Privacy, Microphone: desktop apps must be allowed to use it. Then hold the push to talk key (Right Control until you change it), say the callsign and
  the instruction as you would on frequency, and let go. What was heard shows in Messages in blue and
  under Settings. Recognition runs on this computer: nothing you say leaves it.

Several controllers
  Simulation, Session, "Other controllers". One copy hosts and runs the traffic; the others sign on to it.
  Host: enter your name, press Host this session, and give the others the address, port and join code it shows. With
  Tailscale running on both computers use the address marked Tailscale; on the same home network use the other one.
  Windows Firewall may ask about Wigwag the first time you host: allow it on private networks.
  Join: enter the host's address, the port and the code, tick the positions you will work, press Join.
  Positions: Tower (4R/22L and 13L/31R), Tower Secondary (4L/22R and 13R/31L) and Ground. The host works every position
  nobody has taken, and gets one back when its controller signs off. You can change your ticks while signed on.
  You hear and talk to only the pilots on your own frequencies. Another controller's aircraft answers ON GROUND FREQUENCY
  or ON TOWER FREQUENCY on the command line. Strips you write on, scope settings and windows are your own.
  Pausing, speed, runways, traffic rates and the vice link belong to the host. When the host quits, the session ends.
  Everyone needs the same version of Wigwag.

The tower cab
  The tower button in the bar opens the cab in its own window. Drag to look around, arrow keys to walk, Page Up and Page
  Down to stand or sit, scroll for binoculars. Click a screen or a strip bay to lean in: it is the real display, with its
  buttons, its zoom and its command line, and each ASDE-X and radar keeps its own range and position. Esc steps back.
  Push to talk and typing work wherever you stand. Move the mouse to the top edge for the positions, Arrange screens (drag a
  screen to the desk, a pole or the ceiling; add, resize or remove them), ceiling lights and day or night. At night the red
  task lights come on and the ASDE-X screens go to NITE unless you set one yourself. The layout is remembered.
  Outside is a plain drawing of the airport with this simulation's aircraft. The cab is drawn with three.js (MIT licence).

Tower view in MSFS 2024 (Windows, new and still a trial)
  Shows Wigwag's aircraft in Microsoft Flight Simulator 2024, in the FSLTL models you have installed. Wigwag and MSFS have to
  be on the same Windows PC; the traffic can run on another computer.
  1. FSLTL Traffic Base Models installed for MSFS 2024. Leave the FSLTL injector closed and turn off MSFS's own air traffic
     and airport aircraft.
  2. Load a flight parked at the airport. For the iniBuilds Kennedy, tick Use the MSFS version under Simulation, Session: old
     Terminal 1, no Terminal 2 or 6, Terminal 7 open. Everyone in the session has to have the same airport open.
  3. If another computer hosts, join it from here with no positions ticked. Then press Show aircraft in MSFS.
  4. For the tower cab over MSFS: set MSFS to a window or borderless full screen, then press the tower button here and choose
     Put MSFS outside at the top edge, or use the Wigwag button in the MSFS toolbar (see the folder "MSFS Community folder" in this
     kit). Wigwag lays the cab over the sim and moves the sim's camera with your head. Go to MSFS hides the cab for a moment.
     If the airport slides against the window frames when you look round, use Match MSFS. Leaving the cab gives the camera back.
  Aircraft stop on the parking places of a GSX profile for the airport if one is installed on this PC (it is read, never
  copied or changed), otherwise where Wigwag has the gates. MSFS's own pushback tug shows on a push or a tow. The sim's
  clock is set to Wigwag's; the tick box turns that off. The weather is not set. Without a vice session Wigwag uses the
  real current METAR, so Live Weather in MSFS comes close to it.
  Uses node-simconnect (LGPL 3.0, its licence is in app/node_modules/node-simconnect).

Connecting to vice
  Works with vice release 0.15.6 only (a server refuses any other version, so the server, every vice that
  joins it and this app must all be 0.15.6). Start a session on your own vice server, then press Start new
  simulation in the bar, enter the server address (port 8031: each vice release uses its own port), press FIND SESSIONS,
  pick the session and press Join. The app takes a free position that controls nothing; when the scenario
  has only one position it signs on beside that controller. Messages says what is linked as you join.
  Go arounds need instructor privileges, and beside another controller the app has his: whoever creates
  the session ticks "Sign in with instructor/RPO privileges". Without them an arrival you do not clear
  lands anyway. Departures need no privileges.
  vice 0.15.6 no longer tells a program that signs on which runways the scenario uses, so the app carries
  that for the 37 N90 scenarios in vice 0.15.6 that include Kennedy. With a scenario of your own it takes
  the departure runways from the session's launch settings and adds each landing runway when the first
  arrival joins an approach to it.
  Arrivals come from vice and show from 15 miles out once they are established on the approach. An arrival is on approach's frequency until approach sends it to the tower and it
  checks in; before that the scope answers NOT ON YOUR FREQUENCY and the pilot hears nothing. Clear them to land with CL (one still without it about two miles out asks); one not cleared by short final goes around in vice.
  Departures come from vice too: each scheduled Kennedy departure parks at a gate here about 20 minutes
  before vice has it due, and vice flies it from the moment you clear it for takeoff. Simulation, Traffic lists them
  with their times. Once it is climbing, the departure on the scope is vice's own track, so it turns and
  climbs as vice flies it, out to 15 miles. If someone's vice puts the session back on automatic departures
  the app switches it to manual again and says so; a departure vice launched by itself meanwhile is taken off
  the scope. vice can only fly one from a runway its scenario departs; taxi one to another runway
  and the scope tells you, and vice flies it from its own runway. To do that the app switches the session's
  departures to manual launch and launches the other airports' departures itself on their schedule. It
  puts the session back to automatic when you disconnect or quit.

If something is wrong
  Double click test-windows.cmd. It opens the program for a minute or two, has three pilots speak, and writes
  selftest\report.json and selftest\window.png in this folder. Send those two files back.

Not in this build yet
  A second airport. The ASDE-X font is not available, so the display uses a standard fixed width font.

Squawk codes
  Codes come from the blocks the FAA gives each center (Order JO 7110.66H): the center a flight departs from assigns
  it, so Kennedy departures are mostly 11, 15, 16, 17, 26, 27, 30, 33 and 71, and 42 when they stay in New York
  Center, such as to Philadelphia. Arrivals have a code of the center they left. The order does not cover flights from
  abroad: theirs are of the blocks seen most on real ones. An aircraft with no flight, parked or under tow, has 2000.

Date and time (vice's data)
  Simulation, Date & weather, "A date and time I pick" works like the start time in vice's new sim window. It reads vice's own files on this
  computer (the resources folder of the vice install: wx/metar for the weather, traffic/flights for the flights):
  a calendar coloured by each day's weather, a time of day slider, the METAR for that moment, and a
  button that picks one whose wind suits the runways: within 30 degrees of them, 5 knots or more, and for the
  next three hours if possible. Change the runways before you press play and it picks again. The line under the
  weather says whether it suits the runways in use, and which ones it favors if not. The scope's clock, ATIS and METAR then follow that
  day, and "That day's real flights" under Traffic makes the traffic that day's real schedule at Kennedy. vice has to have been
  run once on the computer so that its data is there. The times on the flight strips, EDCTs and releases go
  along with the clock; a time you wrote on a strip yourself stays. Strips are in UTC, the slider in local time.
  Above the calendar is the traffic of the day you pick, midnight to midnight: arrivals (blue) on top of departures
  (green), as a rate an hour. The light band is the two hours from the time you have set. Point at the graph for the numbers
  there, or click it to start at that time. Point at a day in the calendar for its totals. "Fly these flights" makes
  them the traffic. A few days are missing from vice's data, and some are very quiet, such as in a snow storm.

Recognition with vice's model
  Where vice is installed, the app listens with vice's own recognition model (ggml-rasr-parakeet-v1-q8_0.bin
  in vice's resources/models folder), run by the small helper in app/bin (asdex-parakeet-win32-x64.exe, built
  from the Parakeet code of vice's whisper.cpp fork, MIT licence; its source is in the project's desktop/helper
  folder). It runs on the processor, which needs AVX2: nearly every PC since 2015 has it. Settings, Speaking says which model is in use. If
  vice's model or the helper cannot be used, the app's own is used (NVIDIA's standard Parakeet, from the
  Download button; vice's is that model trained further on air traffic control) and the reason is shown. If you
  downloaded the small Whisper model with an earlier version, the button offers the better one.
  A transmission that is not understood is listened to a second time, and then compared by how it sounds with
  what you could have said, as vice does. Recording goes on for up to 0.6 s after you let go of the key, until you
  have stopped speaking. The microphone is opened when the app starts, so the first word is not lost.

Map credits
  Pavement is the FAA airport diagram's. Taxiways and ramps are the taxiway and apron areas of the FAA NOTAM
  diagram for Kennedy, so a ramp never lies over a taxiway. C6, W and the link across their top follow the
  ASDE-X picture of north cargo.
  The vehicle service roads are from OpenStreetMap, (c) OpenStreetMap contributors, under the Open Database Licence
  (openstreetmap.org/copyright).
