#let account = sys.inputs.at("accountName", default: "")
#let program = sys.inputs.at("programName", default: "")
#let address = sys.inputs.at("address", default: "")
#let eligibility = sys.inputs.at("eligibilityStatus", default: "")

#set page(paper: "us-letter", margin: 1in)
#set text(font: "New Computer Modern", size: 11pt)

= Application Summary

#v(1em)

*Account Name:* #account \
*Program:* #program \
*Service Address:* #address \
*Eligibility Status:* #eligibility

#v(2em)

This document summarizes the application details for the account above.