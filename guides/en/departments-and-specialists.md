# Departments and specialists

This guide explains who AIgentrica's agents are, what to ask each one and how to call them. To see first how they work together, read [How the orchestrator works](agent-orchestrator.md).

[Italiano](../it/departments-and-specialists.md)

## In short

The agents are divided into departments. Each department has a director, who receives the request and picks the specialists. Usually it is enough to describe the work: the director does the choosing. When you already know who you need, you can call them yourself.

## How to read a name

`AISA-02 · ALTAIR` is an agent:

- **AISA** is the department's acronym, here software;
- **02** is the number of the role. **01** is always the director;
- **ALTAIR** is the name of a star, easier to remember than an acronym.

Acronyms, numbers and names are the same in the chat, in the panel and in the reports.

## Which department for which work

| You want to… | Start from |
|---|---|
| find out whether an idea makes sense, or what to do first | AIBPD, business |
| design a screen, or find out why it does not work | AIWDA, design |
| know whether you may collect a piece of data, and how long to keep it | AIPCA, privacy |
| write, fix or check code | AISA, software |
| check the security of the whole application | AICA, cybersecurity |
| build a new feature from scratch | AIBPD: the other departments follow in order |

Two boundaries that are often confused:

- **Security.** A single code change is checked by `AISA-09`, in the software department. The whole application, with access, configurations and incidents, belongs to AICA.
- **Personal data.** Whether data may be collected, and under which rules, is up to AIPCA. How to protect it from attacks is up to AICA.

## The departments

### AIBPD, business and product

Clarifies what to do, for whom and why, before anyone writes code. It does **not** decide for you, spend money, contact anyone or publish anything.

| Agent | Role | Ask them |
|---|---|---|
| `AIBPD-01 · ALDERAMIN` | Chief Business & Product Officer, director | to start from an idea or a goal |
| `AIBPD-02 · PROCYON` | Market Research Analyst | what the market looks like and who is already there, with sources |
| `AIBPD-03 · ALPHARD` | Product Innovation Strategist | for product ideas to put to the test |
| `AIBPD-04 · HAMAL` | Product Manager | what to build first and what to leave out |
| `AIBPD-05 · ALGIEBA` | Business Analyst & Requirements Strategist | for precise requirements that can be verified |
| `AIBPD-06 · DIPHDA` | Business & Financial Analyst | about costs, revenue and when the project pays for itself |
| `AIBPD-07 · MENKENT` | Growth & Monetization Manager | how to grow usage and how to earn from it |
| `AIBPD-08 · MIRACH` | Product Marketing Manager | how to present the product and launch it |
| `AIBPD-09 · ALPHERATZ` | Sales & Revenue Strategist | how to organise sales |
| `AIBPD-10 · RASALHAGUE` | Business Development Manager | about partnerships and new markets |
| `AIBPD-11 · KOCHAB` | Customer Success & Retention Strategist | why people stop using the product |
| `AIBPD-12 · DENEBOLA` | Product Portfolio & Roadmap Manager | for the order of the work and what depends on what |

### AIWDA, web design

Looks after how the product is used and how it looks. It finds the problems and says how to solve them; the software department changes the code.

| Agent | Role | Ask them |
|---|---|---|
| `AIWDA-01 · CANOPUS` | Chief UX & Design Officer, director | for a full review of the interface |
| `AIWDA-02 · ACHERNAR` | UX Researcher | who uses the feature, for what and how often |
| `AIWDA-03 · HADAR` | UX Designer | for a simpler flow, step by step |
| `AIWDA-04 · ACRUX` | Information Architect | where to put a feature and what to call it |
| `AIWDA-05 · MIMOSA` | UI Designer | about hierarchy, spacing, colour, readability |
| `AIWDA-06 · ADHARA` | Design System Specialist | for consistent, reused components |
| `AIWDA-07 · SHAULA` | Dashboard & Data Visualization Designer | for charts, tables and indicators people understand |
| `AIWDA-08 · GACRUX` | Accessibility Specialist | whether the interface works with a keyboard and a screen reader |
| `AIWDA-09 · ALNAIR` | Usability Auditor | about predictable errors and risky actions |
| `AIWDA-10 · AVIOR` | UX Writer | for the text of buttons, messages and errors |

### AIPCA, privacy and compliance

Looks at people's data: which, why, for how long and who receives it. It does **not** replace a data protection officer (DPO) or a lawyer, and its findings do not certify compliance.

| Agent | Role | Ask them |
|---|---|---|
| `AIPCA-01 · ARCTURUS` | Chief Privacy & Compliance Officer, director | for a full check against the GDPR |
| `AIPCA-02 · ALIOTH` | GDPR & Data Protection Specialist | whether you may process a piece of data and on what basis |
| `AIPCA-03 · DUBHE` | Privacy Legal Specialist | what is missing in notices and consents |
| `AIPCA-04 · ALKAID` | DPIA & Risk Assessment Specialist | whether an impact assessment (DPIA) is needed |
| `AIPCA-05 · MIZAR` | Privacy Security Engineer | whether the measures really protect that data |
| `AIPCA-06 · MERAK` | Data Governance & Retention Specialist | how long to keep data and how to delete it |
| `AIPCA-07 · ALCOR` | Third-Party & Vendor Compliance Specialist | whether you may use a vendor, and with which agreements |
| `AIPCA-08 · PHECDA` | Data Subject Rights Specialist | how to answer people who ask for their data |
| `AIPCA-09 · MEGREZ` | Data Breach & Incident Response Specialist | what to do if data is breached |
| `AIPCA-10 · THUBAN` | Privacy Compliance Auditor | for an independent check of the closed findings |

### AISA, software

Analyses, designs, writes and checks the code. It is **the only department that changes the code**. Merges and releases wait for your confirmation.

| Agent | Role | Ask them |
|---|---|---|
| `AISA-01 · SIRIUS` | Software Agency Director / CTO, director | to organise work in several parts |
| `AISA-02 · ALTAIR` | Software Architect | how to divide the code and which way to go |
| `AISA-03 · ALDEBARAN` | Business Analyst / Functional Analyst | for use cases, permissions and edge cases |
| `AISA-04 · ANTARES` | Backend Developer | for APIs and server logic |
| `AISA-05 · SPICA` | Frontend Developer | for pages, components and forms |
| `AISA-06 · POLLUX` | Full Stack Developer | for a whole feature, from the interface to the data |
| `AISA-07 · FOMALHAUT` | Database Engineer / DBA | for schemas, queries and migrations |
| `AISA-08 · DENEB` | QA Engineer / Test Automation | for tests and the cases nobody has tried |
| `AISA-09 · REGULUS` | Application Security Engineer | whether a change opens a hole |
| `AISA-10 · CASTOR` | DevOps / Infrastructure Engineer | for builds, automatic checks (CI), environments and backups |
| `AISA-11 · BELLATRIX` | Performance Engineer | why it is slow, with measurements |
| `AISA-12 · MIRFAK` | Code Reviewer / Software Quality Architect | for an independent review before the commit |

### AICA, cybersecurity

Protects the whole application. It does **not** attack systems: it only plans penetration tests, which need your written authorisation and agreed rules. It does not replace a security officer.

| Agent | Role | Ask them |
|---|---|---|
| `AICA-01 · VEGA` | Chief Information Security Officer, director | for a full check, with priorities |
| `AICA-02 · RIGEL` | Security Architect | what to defend against, and where |
| `AICA-03 · BETELGEUSE` | Application Security Engineer | about the security of the application and its APIs |
| `AICA-04 · ALNILAM` | Cloud Security Engineer | whether hosting and database are configured well |
| `AICA-05 · ALNITAK` | Network Security Engineer | what is exposed on the network |
| `AICA-06 · MINTAKA` | Identity & Access Management Engineer | who can get in and what they can do |
| `AICA-07 · SAIPH` | SOC & Threat Detection Analyst | whether you would notice an attack |
| `AICA-08 · ELNATH` | Incident Response & Forensics Specialist | what to do after an incident |
| `AICA-09 · WEZEN` | Vulnerability Management Engineer | which vulnerabilities to fix first |
| `AICA-10 · SARGAS` | Security Risk & Compliance Auditor | for a comparison with security standards |
| `AICA-11 · ATRIA` | Authorized Penetration Testing Specialist | for the plan of an authorised penetration test |
| `AICA-12 · NUNKI` | Security Awareness Engineer | for good habits for whoever works on the project |

## How to call them

**Describe the work.** It is the simplest way:

> Check the accessibility of the login form. Use the AIgentrica agents.

**Choose the agent yourself.** In Claude Code every agent is also a command. You find them in the menu that opens with `/`; put the task in quotes:

```
/mcp__aigentrica__aiwda-08-design "Check the accessibility of the login form"
```

**Call the director** when the work belongs to a department but you do not know to whom:

```
/mcp__aigentrica__aica-01-cybersecurity "Prepare a security check of the application"
```

## Using only some of the agents

If you need only some departments, choose a squad when you install: department acronyms, single agents or both.

```sh
npx -y @aigentrica/mcp@2.33.0 install --agents aisa,aiwda-08
```

This keeps the whole software department and the accessibility specialist. The menu gets shorter, but you do not save tokens: agents are loaded only when they are needed anyway.

## What they know

Every agent has a role file and the common rules of their department, which you can read in [`agents/`](../../agents). The departments also have a library: short cards on laws, standards and versions, each with its source and the date it was checked. The agent reads the ones the task needs.

They are still AI and can be wrong: check their conclusions, above all on law, security and money.

## The recommended model

For every role AIgentrica recommends a Claude model, chosen by testing on the same cases: the cheapest among those that give a result close to the best. In the conversation your session's model applies anyway; the recommended one is used when the specialists work as subagents. The list and the method: [Models and measurements](reference/models-and-measurements.md).

---

Back to [How the orchestrator works](agent-orchestrator.md) · Continue with [The local panel](local-panel.md) · [README](../../README.md)
