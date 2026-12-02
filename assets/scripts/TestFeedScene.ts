import { _decorator, Component, Node } from "cc";
import { FeedAcquisitionService } from "./framework/Platform/FeedAcquisitionService";
import { EnvTool } from "./framework/Platform/sdk/EnvTool";

const { ccclass, property } = _decorator;

@ccclass("TestFeedScene")
export class TestFeedScene extends Component {
  @property(Node) background: Node | null = null;
  @property(Node) testButton: Node | null = null;

  protected start(): void {
    if (EnvTool.isByteDanceMiniGame() && FeedAcquisitionService.isAcquisition()) {
      void FeedAcquisitionService.reportSceneReadyAfterStableRender({
        owner: this.node,
        requiredVisibleNodes: [this.background, this.testButton],
      });
    }
  }
}
