/**
 * CHEPTA: chemical process simulation that runs in the browser.
 *
 * Units in the programming interface: temperature in K, pressure in kPa,
 * compositions as mole fractions. The interfaces (mount, mountProperties, app) convert
 * for display (°C, bar, wt %).
 */
import { createSystem, listComponents as listDatabank, findComponent as findIn, MODELS } from "./thermo/system.js";
import { checkUserData } from "./thermo/user-data.js";
import { bubbleT, bubbleP, pureBoilingPoints } from "./equilibrium/bubble.js";
import { dewT, dewP } from "./equilibrium/dew.js";
import { flash, rachfordRice } from "./equilibrium/flash.js";
import { CheptaError, ERROR_CODES, isCheptaError } from "./util/errors.js";
import { setStrictRanges, strictRanges, withRangePolicy, collectExtrapolations } from "./util/ranges.js";
import { setProgressSink } from "./util/progress.js";
import { txy, pxy, ternaryGrid } from "./equilibrium/diagrams.js";
import { residueCurve } from "./equilibrium/residue.js";
import { binaryAzeotropes, findAzeotrope } from "./equilibrium/azeotrope.js";
import { isLiquidStable } from "./equilibrium/stability.js";
import { phaseEnvelope } from "./equilibrium/envelope.js";
import { propertyChart } from "./equilibrium/charts.js";
import { checkPackage, validCas } from "./contrib/package-check.js";
import { pure, PROPERTIES, PROPERTY_NAMES } from "./thermo/pure.js";
import { steam, steamSat } from "./thermo/iapws/steam.js";
import { mount } from "./ui/mount.js";
import { mountProperties } from "./ui/properties.js";
import { app } from "./ui/app.js";
import { brandLogo } from "./ui/brand.js";
import { system } from "./system.js";
import { EOS_MODELS } from "./thermo/system.js";
import { eosBubbleP, eosBubbleT, eosDewP, eosDewT } from "./equilibrium/phi-phi.js";
import { cubicEos } from "./thermo/eos/cubic.js";
import { henry, henryInfo, gasSolubility, HENRY_GASES } from "./thermo/henry.js";
import { library } from "./thermo/library.js";
import { stream, componentFlows, scaleStream, phaseStream } from "./stream/stream.js";
import { registerUnit, runUnit, unitTypes, unitType, specStatus } from "./units/units.js";
import "./units/reactors.js";   // registers the conversion and yield reactors (proposal 0010, step 3)
import "./units/kinetic-reactors.js";   // the CSTR and the plug-flow reactor (proposal 0010, step 5)
import "./units/columns/column.js";   // the Column block (proposal 0015, milestone M1: the shortcut mode)
import "./units/membrane.js";   // the Membrane block (proposal 0015, milestone M3, step 9)
import "./units/extraction.js";   // the Extraction block (proposal 0015, milestone M3, step 8)
import "./units/pipe.js";   // the Pipe block (proposal 0020)
import "./units/evaporator.js";   // the Evaporator block (proposal 0015, milestone M3, step 10)
import "./units/crystallizer.js";   // the Crystallizer block (proposal 0015, milestone M3, step 10)
import { exchangerArea, exchangerApproach, exchangerRating, overallU, serviceU, foulingRf, filmH, metalConductivity, wallThickness, HEAT_TRANSFER } from "./units/heat-exchange.js";
import { tubeSide, tubeSideText } from "./units/tube-side.js";   // the inside of the tubes: coefficient and pressure drop (proposal 0031, step B1)
import { exchangerTubesText } from "./units/exchanger-tubes.js";   // an exchanger with a calculated tube side, in words (step B2)
import { solveFlowsheet, checkFlowsheet, inspectFlowsheet, flowsheetStatus } from "./flowsheet/flowsheet.js";
import { runFlowsheet, normalizeFlowsheet, flowsheetSystem, flowsheetDocStatus } from "./flowsheet/document.js";
import { utilityTargets, problemTable } from "./flowsheet/heat-targets.js";   // the least heating and cooling (proposal 0031)
import { heatTargetsText } from "./flowsheet/heat-report.js";
import { evaluateNetwork, networkStudy, todaysNetwork } from "./flowsheet/heat-network.js";   // a design of exchangers between streams (proposal 0031, step A5)
import { heatNetworkText } from "./flowsheet/heat-network-report.js";
import { checkProject, readProject, PROJECT_FORMAT } from "./ui/project.js";
import { run, capabilities, OUTCOMES, RESULT_FORMAT } from "./api/dispatcher.js";
import { heatUtilities, pricedLevels, usualLevels } from "./cost/heat-utilities.js";   // several utilities: the least of each and its cost (proposal 0031, step A4)
import { heatUtilitiesText } from "./cost/heat-utilities-report.js";
import { costFlowsheet, saveCost } from "./cost/cost.js";   // the cost estimate of a solved flowsheet (proposal 0032)
import { costSummary, costText, costCsv } from "./cost/report.js";
import { listMachines } from "./cost/machines.js";
import { pricePlant } from "./cost/plant.js";
import { priceMachine } from "./cost/price.js";
import { readOwnPrices } from "./cost/own-prices.js";
import { ASSUMPTIONS as COST_ASSUMPTIONS } from "./cost/sizes.js";
import { MACHINE_KINDS } from "./cost/machine.js";
import { ITEM_KINDS } from "./cost/items.js";
import { operatingCost, operatingCostOf } from "./cost/operating.js";   // running the plant, and a kg of its product
import { operatingSummary, operatingText, operatingCsv } from "./cost/operating-report.js";
import { suggestedPrices } from "./cost/prices.js";
import { energyPrices, energyPricesText } from "./cost/energy-prices.js";   // electricity and gas by country, official statistics
import { capitalRecoveryFactor, netPresentValue } from "./cost/economics.js";
import { sizeDrum, sizeDecanter, flashBlockResult, columnDiameter, membraneArea } from "./sizing/sizing.js";   // the drum, decanter, column and membrane sizes (proposal 0015, M1, M2b, M3)
import { startRun, runAsync, workerStatus } from "./runtime/browser-worker.js";   // the Web Worker (contract 7, M1)
import { userDataDoc, readUserDataFile, mergeUserData, userDataPackage, userDataKeys, USER_DATA_FORMAT } from "./ui/user-data-file.js";
import { ionModel, ionActivities } from "./thermo/electrolyte/model.js";   // ions in water (proposal 0035, steps E1 and E2)
import { aqueousSystem } from "./equilibrium/speciation.js";   // ions at equilibrium and the pH (step E3)
import { flashSolution, flashSolutionText, streamIons } from "./equilibrium/solution-flash.js";   // salts in the flash (step E4)
import { saltCrystallisation, saltSolubility, crystallisationText, crystallisationCsv } from "./equilibrium/salt-solubility.js";   // when a salt crystallises (step E8)
import { solutionPH, titrationCurve, phText, titrationText } from "./equilibrium/ph.js";
import { solutionSheet } from "./equilibrium/solution-sheet.js";
import { listSpecies as listIons, listSalts, ionsOf, dissociation, formationReaction } from "./thermo/electrolyte/ions.js";
import pkg from "../package.json" with { type: "json" };

export const version = pkg.version;

/** The databank's components, and with { userData } the user's own after them (proposal 0012). */
const listComponents = (opts = {}) => listDatabank({ userData: checkUserData(opts?.userData), electrolytes: opts?.electrolytes === true });
/** A component's id from its name, alias, formula or CAS number; with userData the user's own components too. */
const findComponent = (key, userData = null) =>
  findIn(key, userData && typeof userData === "object" && !Array.isArray(userData) ? checkUserData(userData) : null);   // (map passes an index)

import { checkReaction, checkReactions, reactionBalance, reactionProperties, speciesProperties, formationReference, reactionHeat } from "./reactions/reaction.js";
import { reactionRate, rateSpecies, RATE_FORMS, RATE_BASES } from "./reactions/kinetics.js";

export {
  system, app, brandLogo,
  mount, createSystem, listComponents, findComponent, checkUserData, MODELS,
  bubbleT, bubbleP, dewT, dewP, flash, rachfordRice, pureBoilingPoints, txy, pxy, ternaryGrid, residueCurve,
  binaryAzeotropes, findAzeotrope, isLiquidStable, phaseEnvelope, propertyChart, checkPackage, validCas,
  pure, PROPERTIES, PROPERTY_NAMES,
  mountProperties,
  EOS_MODELS, cubicEos, eosBubbleP, eosBubbleT, eosDewP, eosDewT,
  henry, henryInfo, gasSolubility, HENRY_GASES,
  steam, steamSat,
  library,
  stream, componentFlows, scaleStream, phaseStream,
  registerUnit, runUnit, unitTypes, unitType, specStatus,
  exchangerArea, exchangerApproach, exchangerRating, overallU, serviceU, foulingRf, filmH, metalConductivity, wallThickness, HEAT_TRANSFER,
  tubeSide, tubeSideText, exchangerTubesText,
  solveFlowsheet, checkFlowsheet, inspectFlowsheet, flowsheetStatus,
  runFlowsheet, normalizeFlowsheet, flowsheetSystem, flowsheetDocStatus,
  utilityTargets, problemTable, heatTargetsText, evaluateNetwork, networkStudy, todaysNetwork, heatNetworkText, heatUtilities, pricedLevels, usualLevels, heatUtilitiesText,
  checkProject, readProject, PROJECT_FORMAT,
  run, capabilities, OUTCOMES, RESULT_FORMAT, startRun, runAsync, workerStatus,
  sizeDrum, sizeDecanter, flashBlockResult, columnDiameter, membraneArea,
  costFlowsheet, saveCost, costSummary, costText, costCsv, listMachines, priceMachine, pricePlant, readOwnPrices, COST_ASSUMPTIONS, MACHINE_KINDS, ITEM_KINDS,
  operatingCost, operatingCostOf, operatingSummary, operatingText, operatingCsv, suggestedPrices, energyPrices, energyPricesText, capitalRecoveryFactor, netPresentValue,
  userDataDoc, readUserDataFile, mergeUserData, userDataPackage, userDataKeys, USER_DATA_FORMAT,
  checkReaction, checkReactions, reactionBalance, reactionProperties, speciesProperties, formationReference, reactionHeat, reactionRate, rateSpecies, RATE_FORMS, RATE_BASES,
  ionModel, ionActivities, listIons, listSalts, ionsOf, dissociation, formationReaction,
  aqueousSystem, solutionPH, solutionSheet, titrationCurve, phText, titrationText, flashSolution, flashSolutionText, streamIons, saltCrystallisation, saltSolubility, crystallisationText, crystallisationCsv,
  CheptaError, ERROR_CODES, isCheptaError,
  // records outside their range: continued with a warning, or refused in the strict mode (the maintainer, 2026-11-13)
  setStrictRanges, strictRanges, withRangePolicy, collectExtrapolations,
  // the progress of a long calculation, for a worker's entry (src/util/progress.js; decision 2026-11-14-06)
  setProgressSink,
  // the names before the rename to CHEPTA (version 0.3): the same class and function
  CheptaError as FugacityError, isCheptaError as isFugacityError,
};
