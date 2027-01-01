# Salts, acids and caustic on the screen

Steps for five common tasks, each from an empty project. What the calculation can and cannot do: [electrolytes.md](electrolytes.md). The same five tasks are run on the screen by
`node scripts/check-ion-tasks-screen.mjs`, which compares them with the engine.

## The same start every time

1. **Flowsheet, Components:** type a name or formula (`NaOH`, `caustic soda`, `KNO3`, `sodium acetate`). Add `water`.
2. **Press "Use Salts in water"** in the yellow line. It takes Pitzer, or electrolyte NRTL when methanol or ethanol is there. To change it: Method, at the top.

| Ion model | Take it for |
|---|---|
| Pitzer | salts, acids and caustic up to medium strength: the more accurate one |
| Electrolyte NRTL | strong acid and caustic that boil or evaporate; water with methanol or ethanol |

One unit can have a model of its own: the unit's form, "Property method".

**Feeds:** "kg/h and %" takes a total and % by mass; water is the rest. **Results:** press a stream, then "Ions in the water"; or Table, "Show the ions". Excel always has the ions; the CSV has them while they are shown.

## a. Neutralise acid waste water with 50 % caustic

1. Place a **Mixer**. Press "Add a feed to this inlet" twice: the waste water (10 100 kg/h, 1 % HCl) and the caustic (200 kg/h, 50 % NaOH), both 25 °C and 101.325 kPa.
2. Press the stream that leaves. In **pH target** type 7, choose the caustic feed, press "Set the pH target".
3. Result: 221.6 kg/h caustic, 30.0 °C.

![The pH target and the ions of the stream](../ui-review/2027-01-01-ion-screens/a3-ph-target.png)

## b. Evaporate brine and crystallise the salt

1. **Separator, Evaporator.** Add a feed: 10 000 kg/h, 10 % NaCl, 25 °C, 150 kPa. In the evaporator choose the concentration of the product: 0.25.
2. **Separator, Crystallizer.** Press the evaporator's product stream, "Goes to": the crystallizer.
3. In the crystallizer: the salt, "Evaporative", 2000 kg/h water, pressure 20 kPa.
4. Result: 7095 kg/h steam, 628 kg/h salt.

## c. Scrub SO2 with caustic, liquid sent round

1. Components: water, SO2, NaOH, CO2, nitrogen, oxygen. Place a **Column**, choose "Absorber", 3 stages, 103 kPa. Add the flue gas as a feed.
2. Place a **Mixer** with two feeds (caustic 230 kg/h of 50 %, water 1200 kg/h) and a **Splitter** with 0.98 to the first outlet.
3. "Goes to": mixer to column, column bottom to splitter, splitter's first stream to mixer.
4. Under "Feed stages" the form lists which stream enters where. The gas belongs at the bottom: press "Exchange the two" if it is not.
5. Press the stream that leaves the splitter: pH target 6.5, by the caustic.
6. Result: 267 kg/h caustic, 99.3 % of the SO2 taken out.

## d. Distil ethanol with CaCl2

1. Components: water, ethanol, CaCl2. The button now offers electrolyte NRTL.
2. Place a **Column** with two feeds: salt with ethanol (3 kmol/h water, 24 ethanol, 3 CaCl2, 66.85 °C), then water with ethanol (70 and 30 kmol/h, 81.85 °C).
3. 16 stages, feed stages `2, 9`, reflux ratio 1, distillate 53 kmol/h, 101.325 kPa.
4. **Separator, Flash drum** at 122.85 °C on the bottom stream concentrates the salt again.
5. Result: 996 kW in the reboiler; 51.7 kmol/h ethanol in 53 kmol/h distillate.

## e. Saponify ethyl acetate in a tank

1. Components: water, NaOH, ethyl acetate, ethanol, sodium acetate, acetic acid. Method Pitzer.
2. **Reactions, Add a reaction:** ethyl acetate −1, sodium hydroxide −1, sodium acetate 1, ethanol 1. Open "Kinetics", choose the power law, type k0 19730 and Ea 47.146 kJ/mol. Only slow reactions are written; neutralisation happens by itself.
3. **Reactor, CSTR** with two feeds: 4999 kg/h with 0.881 % ethyl acetate, 5002 kg/h with 0.440 % NaOH, 25 °C. Tick the reaction, volume 5 m³, duty 0.
4. Result: 69.9 % of the caustic converted, pH 12.1.

## The pH of one solution, without a flowsheet

**Calculations, pH and ions.** Add what is in the water, type the amounts (mol per kg of water, or % by mass) and the temperature. You get the pH, every ion, the density and how near each crystal is: above 1 it falls out.
Everything is taken as dissolved and no gas leaves; for crystals and gas use a flowsheet.

![pH and ions of one solution](../ui-review/2027-01-01-ion-screens/f-ph-1280-light.png)

## Your own numbers for a pair of ions

**Data, My data, Ion pairs in water.** Choose the two ions and the ion model, type your numbers beside CHEPTA's, give the source, press "Add to this project". Results then say "your own numbers are used for …".

| Good to know | |
|---|---|
| For one ion model | numbers for Pitzer are not used by electrolyte NRTL, and the other way round |
| Without a change with temperature | taken as known at 25 °C: a warning below 15 and above 35 °C |
| Solubility | moves with your numbers, because CHEPTA fitted its crystals beside its own |
| Strong acid or caustic, heat only | stays as CHEPTA has it |
