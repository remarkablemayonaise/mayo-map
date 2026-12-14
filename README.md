# MayoCoin BOINC Wallet Map

A small Node.js web application for mapping **BOINC team usernames** to their **MayoCoin Stellar wallet addresses**.

The live service is:

**https://map.mayocoin.eu.org/**

The map is used by MayoCoin to associate BOINC crunchers with the Stellar address where their MayoCoin rewards should be sent.

## How it works

A user:

1. Selects their BOINC project.
2. Enters their BOINC username.
3. Enters their MayoCoin Stellar `G...` address.
4. The application checks that:
   - the Stellar address is valid;
   - the wallet has a MayoCoin trustline;
   - the BOINC username belongs to the MayoCoin team for the selected project.
5. If everything checks out, the username and wallet address are stored in MongoDB.

Existing usernames cannot be registered again through the webform. Wallet changes are handled manually by the administrator after verification.

## Supported BOINC teams

### MilkyWay@home

MayoCoin team:

https://milkyway.cs.rpi.edu/milkyway/team_display.php?teamid=179619

MilkyWay@home is generally well suited to CPU crunching.

### Einstein@Home

MayoCoin team:

https://einsteinathome.org/community/teams/229675

Einstein@Home is particularly useful for GPU crunching, although CPU crunchers are welcome too.

## Stellar / MayoCoin

The application verifies that the supplied Stellar account has a trustline for the configured MayoCoin asset.

The asset configuration is supplied through environment variables:

```text
ASSET_CODE=MayoCoin
ASSET_ISSUER=G...
HORIZON_URL=https://horizon.stellar.org
