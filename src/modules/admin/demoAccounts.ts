/** Test fixture accounts created by `npm run seed` (local development and CI only; never on the server). */
export const DEMO_IDS = {
  agencyUser: "usr_demo_agency",
  driverUser: "usr_demo_driver",
  adminUser: "usr_demo_admin",
  lenderUser: "usr_demo_lender",
  agencyOrg: "org_demo_saffron",
};

export const DEMO_ACCOUNTS = [
  { role: "AGENCY", label: "Agency", name: "Saffron Lane Traders (Demo)", phone: "+919000000001", userId: DEMO_IDS.agencyUser },
  { role: "DRIVER", label: "Driver", name: "Arjun Rao (Demo)", phone: "+919000000002", userId: DEMO_IDS.driverUser },
  { role: "ADMIN", label: "Admin", name: "Rihla Ops (Demo)", phone: "+919000000099", userId: DEMO_IDS.adminUser },
  { role: "LENDER", label: "Lender", name: "Demo Finance Partner desk", phone: "+919000000098", userId: DEMO_IDS.lenderUser },
  { role: "AGENCY", label: "Agency (UAE)", name: "Desert Rose Trading Demo LLC", phone: "+971500000001", userId: "usr_demo_agency3" },
  { role: "DRIVER", label: "Driver (UAE)", name: "Faisal Khan (Demo)", phone: "+971500000002", userId: "usr_demo_drv6" },
] as const;
