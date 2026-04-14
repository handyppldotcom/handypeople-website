// /widgets/firebase/functionsInit.js
import { app } from "./firebaseInit.js";
import { getFunctions } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-functions.js";

export const functions = getFunctions(app, "us-central1");
