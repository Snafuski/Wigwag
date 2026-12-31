THE AIRPORTS FOLDER

One folder for each airport, named by its ICAO code (KJFK). The program lists every folder it finds in its own airports folder
and in yours. Yours opens from Simulation, Session, "Open the airports folder". Updates never touch it.

  airport.json      needed    names, positions and frequencies, runways in use, terminals, vehicles, weather stations
  traffic.json      needed    airlines, how often and when they fly, tows, rollout exits
  gates.json        optional  each gate: how an aircraft stands on it, what fits, who uses it
  departures.json   optional  fix codes, departure headings, named climbs, go arounds, approach names
  map.json          needed    runways, taxiways, ramps, where the gates are, buildings, roads (made by the map tools, not by hand)
  radar.json        optional  the STARS maps for the Tower Display Workstation
  vice.json         optional  what the vice link needs to know about the vice scenarios that include the airport

CHANGING AN AIRPORT THAT IS THERE ALREADY
  1. In your airports folder make a folder with its code: KJFK
  2. In it make a file with the name of the one you want to change: traffic.json
  3. Write only what you want different, and start a new simulation:

         {
           "airlines": {
             "JBU": { "terminal": "T6" }
           }
         }

  Your file is laid over the program's, name by name. Everything you leave out stays as it is and keeps getting updates.
    a new name           is added
    null                 takes something out:  "VIV": null
    a list, [ ... ]      replaces the whole list; so do "aircraft" and "size"
  map.json is the exception: a full one of yours is used instead of the program's.
  The Examples folder has files to copy. You may write comments, after //, and a comma too many does no harm.

IF SOMETHING IS WRONG
  The program says what and on which line, in Messages and under Simulation, Session:
         traffic.json, line 4: JBU: there is no terminal T66 (did you mean T6?)
  Only that airline or gate goes back to how it was; the rest of your changes are used. A file that cannot be read at all is left
  out. The same window says which of your files are in use.

airport.json
  icao, iata, name     KJFK, JFK, John F. Kennedy International
  radio                what the tower and ground are called on the air: Kennedy
  departure            the departure facility's radio name and frequency
  timeZone             America/New_York
  reference            [longitude, latitude] of the map's zero point; the map is in feet from there, x east, y north
  tower                [longitude, latitude] of the tower
  elevation, magVar    feet; degrees of west variation
  positions            the controller positions. One with "runways" is a tower that works those runways; the first staffed
                       Ground is the one pilots call
  runways.start        the runways in use when the program starts
  runways.configs      the RWY CONFIG list: [landing runways, departure runways]
  runways.notFor       runways a type does not use, for landing and for departure
  runways.departPreferred   {"13L": "13R"}: with both departing, 13R is planned rather than 13L
  taxi                 the two taxiways that go round the terminals, one way each; the names of the ramp entrances (a pattern);
                       the entrances a terminal's arrivals normally use (usualEntries), and one more for the gates right
                       beside it (nearEntries)
  terminals            every terminal, cargo ramp and hangar on the map: its kind (passenger, cargo, hangar, general) and how it is said
                       "closed": the date it closed. The building stays on the map, but nothing is sent to its gates
  defaultTerminal, overflowTerminals, cargoRamp
  vehicles             the operations vehicles and where they are based
  weather              neighbours to show, stations to ask for, stations with a D-ATIS
  vice                 the facility, and the cell of vice's historical flights
  radar                the maps shown at the start, and the controller symbols on arrivals and departures
  text                 paragraphs of the help and About windows that are about this airport

traffic.json
  airlines             by three letter code. An airline at two terminals has an entry for each: "RPA T8" and "RPA T4"
    terminal           where it is, as named in airport.json
    movementsPerDay    its landings and takeoffs together in a day. This is its share of the traffic: how much there is in all
                       is still set by the rates under Simulation, Traffic
    aircraft           the types it brings, and how often each compared with the others: { "A321": 3, "B738": 1 }
    busyHours          when it flies, local time: "0600-2300". It may run past midnight: "2200-0400"
    landingsByHour, takeoffsByHour   instead of busyHours, for a closer fit: 24 numbers each, from midnight on. They give the
                       shape of the day; movementsPerDay says how much of it
    cargo              true for a freight airline
  terminalGuide        where an airline goes that is not in the list (only vice sends those)
  terminalRules        airlines with more than one terminal; the first rule that fits
  flightNumbers        {airline: {terminal: [first, how many], other: [first, how many]}}, for flights not in the list below
  flights              {airline: {dep: "number airport type, ...", arr: "..."}}: flights it really has here; they are used
                       first, with the airport they go to or come from
  fliesFor             regionals in another airline's colours, so pilots say "the Delta Embraer"
  freighters           freighters of passenger airlines, and the ramp they use
  generalAviation      the ramp for business and private aircraft, and which operators and types those are (any N-number is one too)
  tows                 the hangars and hard stands, who uses them, how often and for how long
  rolloutExits         by landing runway, for narrow (n) and wide (h) bodies: [exit, how often, feet from the threshold]
  destinations         by airline, the airports it serves from here: "DAL": "KATL KBOS". A flight that no schedule gives one goes to or comes
                       from one of them that its type reaches; they are the TO and FROM on the strips
  distances            "0:KEWR,KLGA;1:KHPN": fifties of nautical miles to each airport, for the takeoff weight

gates.json             by terminal and gate: "T4:31"
  airlines             who uses it, and how often compared with that airline's other gates: { "DAL": 5, "KLM": 1 }
  maxWingspan          feet. Nothing wider is sent there (an A321 is 117, a 777-300ER 213, an A380 262)
  size                 how often each size stands there: regional, narrow, wide, super
  nose                 the way the aircraft points when parked, true heading
  pushFaces            the way it faces at the end of its pushback, true heading
  leaveBy              the taxiway it comes out of the ramp at
  blocks               the gates that cannot be used at the same time
  hardStand            true for a stand away from the terminal
  closed               true: nothing is sent there
  A gate can only be changed or closed here. A new one has to be on the map first.

departures.json        headings are magnetic
  fixCodes             [exit, the code shown in the data block]; # stands for a digit
  exitsFor             [the exits, the airports they are used for]: a departure gets one that goes with its destination
  exitGroups, groupNames   the group of each exit, and its short name in the Departure Headings box
  runways              by runway: exits, SID, heading, altitude
  sets                 another set of departures for a runway while its partner is not departing
  fixes                [longitude, latitude]
  climbs               the initial climbs that have a name; "heard" is how the recognizer may write it
  noSid, sidRoutes     what is flown with no SID, and the SIDs that go from fix to fix
  onCourse, vectors    what the departure controller does after the climb
  goAround             heading by runway, and the altitude
  approaches           what crews call the approaches
                       "joins" (by runway) is how flights turn onto a straight-in final: "far", the share already lined up
                       at nine and a half miles; "near", how far out the others join, in miles, from the closest to the
                       furthest; "left", the share that come from the left of it; "angle", the cut onto it in degrees.
                       A runway with none is flown straight in. "instrumentPaths" (by runway) is a charted route onto
                       the final for bad weather, when the one in "paths" is not flown: its fixes, the miles from the
                       threshold to where the final begins ("join"), heights along it, and the missed approach.
