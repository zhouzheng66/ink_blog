---
title: "ERC-721 与 NFT"
status: "published"
publishedAt: "2023-07-11T12:00:00+08:00"
summary: "从 Token ID、所有权与授权方法入手，看看合约怎样管理每一枚 NFT。"
category: "合约开发"
tags: ["以太坊", "ERC", "ERC-721", "NFT"]
---

![文章封面](./images/photo-544862847bb9.webp)

ERC-721是以太坊上的一种非同质化代币（Non-Fungible Token，NFT）标准。与传统的代币不同，每一个ERC-721代币都是独一无二的，具有唯一的属性和价值。ERC-721标准定义了一组函数和事件，用于管理和交易这些非同质化代币。

下面是一些关键概念和功能的讲解：

1. 代币唯一性：每一个ERC-721代币都有一个唯一的标识符（Token ID），代表它的独特性质。这使得ERC-721代币非常适合代表数字艺术品、游戏道具、房地产等具有个体差异和稀缺性的资产。
2. 代币所有权：ERC-721标准定义了一个映射（mapping）来跟踪每个代币的所有者。通过调用**`balanceOf`**函数，可以查询某个地址所拥有的ERC-721代币数量。而**`ownerOf`**函数则可以查询指定代币ID的所有者地址。
3. 代币转移：ERC-721代币可以在所有者之间进行转移。转移所有权需要调用**`transferFrom`**函数，指定当前所有者、目标所有者和代币ID。只有代币的当前所有者或被授权的地址才能进行转移操作。
4. 授权和操作符：除了直接转移所有权，代币所有者还可以通过授权来委托其他地址对其代币进行操作。使用**`approve`**函数，代币所有者可以授权特定地址对指定代币进行操作，如转移或进行其他交互。**`setApprovalForAll`**函数可以一次性授权某个地址对所有代币进行操作。
5. 事件通知：ERC-721合约定义了一组事件（events），用于在代币转移、授权和操作发生时通知外部观察者。通过订阅这些事件，可以实时获取代币的转移和状态变化信息。

ERC-721标准为非同质化代币提供了一种标准化的接口，使得这些代币能够在以太坊生态系统中无缝地交互和集成。它为数字艺术市场、游戏产业、虚拟世界等领域提供了一种方便且可扩展的代币化解决方案，并为数字资产的真实所有权和交易提供了基础。

ERC721 和 ERC20 不同它是由以太坊社区中的开发者提出和推广的。没有官方的规范文档

```solidity
pragma solidity ^0.4.24;

import "./IERC721.sol";
import "./IERC721Receiver.sol";
import "../../math/SafeMath.sol";
import "../../utils/Address.sol";
import "../../introspection/ERC165.sol";

/**
 * @title ERC721 Non-Fungible Token Standard basic implementation
 * @dev see https://github.com/ethereum/EIPs/blob/master/EIPS/eip-721.md
 */
contract ERC721 is ERC165, IERC721 {

  using SafeMath for uint256;
  using Address for address;

  // Equals to `bytes4(keccak256("onERC721Received(address,address,uint256,bytes)"))`
  // which can be also obtained as `IERC721Receiver(0).onERC721Received.selector`
  bytes4 private constant _ERC721_RECEIVED = 0x150b7a02;

  // Mapping from token ID to owner
  mapping (uint256 => address) private _tokenOwner;

  // Mapping from token ID to approved address
  mapping (uint256 => address) private _tokenApprovals;

  // Mapping from owner to number of owned token
  mapping (address => uint256) private _ownedTokensCount;

  // Mapping from owner to operator approvals
  mapping (address => mapping (address => bool)) private _operatorApprovals;

  bytes4 private constant _InterfaceId_ERC721 = 0x80ac58cd;
  /*
   * 0x80ac58cd ===
   *   bytes4(keccak256('balanceOf(address)')) ^
   *   bytes4(keccak256('ownerOf(uint256)')) ^
   *   bytes4(keccak256('approve(address,uint256)')) ^
   *   bytes4(keccak256('getApproved(uint256)')) ^
   *   bytes4(keccak256('setApprovalForAll(address,bool)')) ^
   *   bytes4(keccak256('isApprovedForAll(address,address)')) ^
   *   bytes4(keccak256('transferFrom(address,address,uint256)')) ^
   *   bytes4(keccak256('safeTransferFrom(address,address,uint256)')) ^
   *   bytes4(keccak256('safeTransferFrom(address,address,uint256,bytes)'))
   */

  constructor()
    public
  {
    // register the supported interfaces to conform to ERC721 via ERC165
    _registerInterface(_InterfaceId_ERC721);
  }

  /**
   * @dev Gets the balance of the specified address
   * @param owner address to query the balance of
   * @return uint256 representing the amount owned by the passed address
   */
  function balanceOf(address owner) public view returns (uint256) {
    require(owner != address(0));
    return _ownedTokensCount[owner];
  }

  /**
   * @dev Gets the owner of the specified token ID
   * @param tokenId uint256 ID of the token to query the owner of
   * @return owner address currently marked as the owner of the given token ID
   */
  function ownerOf(uint256 tokenId) public view returns (address) {
    address owner = _tokenOwner[tokenId];
    require(owner != address(0));
    return owner;
  }

  /**
   * @dev Approves another address to transfer the given token ID
   * The zero address indicates there is no approved address.
   * There can only be one approved address per token at a given time.
   * Can only be called by the token owner or an approved operator.
   * @param to address to be approved for the given token ID
   * @param tokenId uint256 ID of the token to be approved
   */
  function approve(address to, uint256 tokenId) public {
    address owner = ownerOf(tokenId);
    require(to != owner);
    require(msg.sender == owner || isApprovedForAll(owner, msg.sender));

    _tokenApprovals[tokenId] = to;
    emit Approval(owner, to, tokenId);
  }

  /**
   * @dev Gets the approved address for a token ID, or zero if no address set
   * Reverts if the token ID does not exist.
   * @param tokenId uint256 ID of the token to query the approval of
   * @return address currently approved for the given token ID
   */
  function getApproved(uint256 tokenId) public view returns (address) {
    require(_exists(tokenId));
    return _tokenApprovals[tokenId];
  }

  /**
   * @dev Sets or unsets the approval of a given operator
   * An operator is allowed to transfer all tokens of the sender on their behalf
   * @param to operator address to set the approval
   * @param approved representing the status of the approval to be set
   */
  function setApprovalForAll(address to, bool approved) public {
    require(to != msg.sender);
    _operatorApprovals[msg.sender][to] = approved;
    emit ApprovalForAll(msg.sender, to, approved);
  }

  /**
   * @dev Tells whether an operator is approved by a given owner
   * @param owner owner address which you want to query the approval of
   * @param operator operator address which you want to query the approval of
   * @return bool whether the given operator is approved by the given owner
   */
  function isApprovedForAll(
    address owner,
    address operator
  )
    public
    view
    returns (bool)
  {
    return _operatorApprovals[owner][operator];
  }

  /**
   * @dev Transfers the ownership of a given token ID to another address
   * Usage of this method is discouraged, use `safeTransferFrom` whenever possible
   * Requires the msg sender to be the owner, approved, or operator
   * @param from current owner of the token
   * @param to address to receive the ownership of the given token ID
   * @param tokenId uint256 ID of the token to be transferred
  */
  function transferFrom(
    address from,
    address to,
    uint256 tokenId
  )
    public
  {
    require(_isApprovedOrOwner(msg.sender, tokenId));
    require(to != address(0));

    _clearApproval(from, tokenId);
    _removeTokenFrom(from, tokenId);
    _addTokenTo(to, tokenId);

    emit Transfer(from, to, tokenId);
  }

  /**
   * @dev Safely transfers the ownership of a given token ID to another address
   * If the target address is a contract, it must implement `onERC721Received`,
   * which is called upon a safe transfer, and return the magic value
   * `bytes4(keccak256("onERC721Received(address,address,uint256,bytes)"))`; otherwise,
   * the transfer is reverted.
   *
   * Requires the msg sender to be the owner, approved, or operator
   * @param from current owner of the token
   * @param to address to receive the ownership of the given token ID
   * @param tokenId uint256 ID of the token to be transferred
  */
  function safeTransferFrom(
    address from,
    address to,
    uint256 tokenId
  )
    public
  {
    // solium-disable-next-line arg-overflow
    safeTransferFrom(from, to, tokenId, "");
  }

  /**
   * @dev Safely transfers the ownership of a given token ID to another address
   * If the target address is a contract, it must implement `onERC721Received`,
   * which is called upon a safe transfer, and return the magic value
   * `bytes4(keccak256("onERC721Received(address,address,uint256,bytes)"))`; otherwise,
   * the transfer is reverted.
   * Requires the msg sender to be the owner, approved, or operator
   * @param from current owner of the token
   * @param to address to receive the ownership of the given token ID
   * @param tokenId uint256 ID of the token to be transferred
   * @param _data bytes data to send along with a safe transfer check
   */
  function safeTransferFrom(
    address from,
    address to,
    uint256 tokenId,
    bytes _data
  )
    public
  {
    transferFrom(from, to, tokenId);
    // solium-disable-next-line arg-overflow
    require(_checkAndCallSafeTransfer(from, to, tokenId, _data));
  }

  /**
   * @dev Returns whether the specified token exists
   * @param tokenId uint256 ID of the token to query the existence of
   * @return whether the token exists
   */
  function _exists(uint256 tokenId) internal view returns (bool) {
    address owner = _tokenOwner[tokenId];
    return owner != address(0);
  }

  /**
   * @dev Returns whether the given spender can transfer a given token ID
   * @param spender address of the spender to query
   * @param tokenId uint256 ID of the token to be transferred
   * @return bool whether the msg.sender is approved for the given token ID,
   *  is an operator of the owner, or is the owner of the token
   */
  function _isApprovedOrOwner(
    address spender,
    uint256 tokenId
  )
    internal
    view
    returns (bool)
  {
    address owner = ownerOf(tokenId);
    // Disable solium check because of
    // https://github.com/duaraghav8/Solium/issues/175
    // solium-disable-next-line operator-whitespace
    return (
      spender == owner ||
      getApproved(tokenId) == spender ||
      isApprovedForAll(owner, spender)
    );
  }

  /**
   * @dev Internal function to mint a new token
   * Reverts if the given token ID already exists
   * @param to The address that will own the minted token
   * @param tokenId uint256 ID of the token to be minted by the msg.sender
   */
  function _mint(address to, uint256 tokenId) internal {
    require(to != address(0));
    _addTokenTo(to, tokenId);
    emit Transfer(address(0), to, tokenId);
  }

  /**
   * @dev Internal function to burn a specific token
   * Reverts if the token does not exist
   * @param tokenId uint256 ID of the token being burned by the msg.sender
   */
  function _burn(address owner, uint256 tokenId) internal {
    _clearApproval(owner, tokenId);
    _removeTokenFrom(owner, tokenId);
    emit Transfer(owner, address(0), tokenId);
  }

  /**
   * @dev Internal function to clear current approval of a given token ID
   * Reverts if the given address is not indeed the owner of the token
   * @param owner owner of the token
   * @param tokenId uint256 ID of the token to be transferred
   */
  function _clearApproval(address owner, uint256 tokenId) internal {
    require(ownerOf(tokenId) == owner);
    if (_tokenApprovals[tokenId] != address(0)) {
      _tokenApprovals[tokenId] = address(0);
    }
  }

  /**
   * @dev Internal function to add a token ID to the list of a given address
   * @param to address representing the new owner of the given token ID
   * @param tokenId uint256 ID of the token to be added to the tokens list of the given address
   */
  function _addTokenTo(address to, uint256 tokenId) internal {
    require(_tokenOwner[tokenId] == address(0));
    _tokenOwner[tokenId] = to;
    _ownedTokensCount[to] = _ownedTokensCount[to].add(1);
  }

  /**
   * @dev Internal function to remove a token ID from the list of a given address
   * @param from address representing the previous owner of the given token ID
   * @param tokenId uint256 ID of the token to be removed from the tokens list of the given address
   */
  function _removeTokenFrom(address from, uint256 tokenId) internal {
    require(ownerOf(tokenId) == from);
    _ownedTokensCount[from] = _ownedTokensCount[from].sub(1);
    _tokenOwner[tokenId] = address(0);
  }

  /**
   * @dev Internal function to invoke `onERC721Received` on a target address
   * The call is not executed if the target address is not a contract
   * @param from address representing the previous owner of the given token ID
   * @param to target address that will receive the tokens
   * @param tokenId uint256 ID of the token to be transferred
   * @param _data bytes optional data to send along with the call
   * @return whether the call correctly returned the expected magic value
   */
  function _checkAndCallSafeTransfer(
    address from,
    address to,
    uint256 tokenId,
    bytes _data
  )
    internal
    returns (bool)
  {
    if (!to.isContract()) {
      return true;
    }
    bytes4 retval = IERC721Receiver(to).onERC721Received(
      msg.sender, from, tokenId, _data);
    return (retval == _ERC721_RECEIVED);
  }
}

```

以下是ERC721合约中的所有方法及其返回值的描述：

1. **`name()`**
    - 描述：返回ERC721代币的名称。
    - 返回值类型：**`string memory`**
    - 用法：通过调用该函数，你可以获取ERC721代币的名称。
2. **`symbol()`**
    - 描述：返回ERC721代币的符号。
    - 返回值类型：**`string memory`**
    - 用法：通过调用该函数，你可以获取ERC721代币的符号，通常用于标识代币。
3. **`totalSupply()`**
    - 描述：返回ERC721代币的总供应量。
    - 返回值类型：**`uint256`**
    - 用法：通过调用该函数，你可以获取ERC721代币的总数量。
4. **`balanceOf(address owner)`**
    - 描述：返回指定地址所拥有的ERC721代币数量。
    - 返回值类型：**`uint256`**
    - 用法：传入一个地址作为参数，该函数将返回该地址所拥有的ERC721代币数量。
5. **`ownerOf(uint256 tokenId)`**
    - 描述：返回指定ERC721代币ID的所有者地址。
    - 返回值类型：**`address`**
    - 用法：传入一个ERC721代币ID作为参数，该函数将返回该代币的当前所有者地址。
6. **`approve(address to, uint256 tokenId)`**
    - 描述：授权一个地址对指定ERC721代币进行操作。
    - 返回值类型：无
    - 用法：传入一个地址和ERC721代币ID作为参数，该函数将授权该地址对指定代币进行操作。
7. **`getApproved(uint256 tokenId)`**
    - 描述：返回对指定ERC721代币进行操作的已授权地址。
    - 返回值类型：**`address`**
    - 用法：传入一个ERC721代币ID作为参数，该函数将返回已经被授权对该代币进行操作的地址。
8. **`setApprovalForAll(address operator, bool approved)`**
    - 描述：授权或撤销对某个地址的全部代币操作权限。
    - 返回值类型：无
    - 用法：传入一个地址和布尔值作为参数，如果布尔值为true，表示授权该地址对所有ERC721代币进行操作；如果布尔值为false，表示撤销该地址对所有ERC721代币的操作权限。
9. **`isApprovedForAll(address owner, address operator)`**
    - 描述：检查某个地址是否被授权对另一个地址的全部代币进行操作。
    - 返回值类型：**`bool`**
    - 用法：传入两个地址作为参数，该函数将返回一个布尔值，表示第一个地址是否已经授权给第二个地址对其全部代币进行操作。
10. **`transferFrom(address from, address to, uint256 tokenId)`**
    - 描述：将ERC721代币的所有权从一个地址转移给另一个地址。
    - 返回值类型：无
    - 用法：传入原所有者地址、目标地址和ERC721代币ID作为参数，该函数将实现ERC721代币的所有权转移。
11. **`safeTransferFrom(address from, address to, uint256 tokenId)`**
    - 描述：安全地将ERC721代币的所有权从一个地址转移给另一个地址。
    - 返回值类型：无
    - 用法：传入原所有者地址、目标地址和ERC721代币ID作为参数，该函数将实现ERC721代币的所有权转移，并在目标地址是合约时，调用目标合约的**`onERC721Received`**函数。
12. **`safeTransferFrom(address from, address to, uint256 tokenId, bytes memory _data)`**
    - 描述：安全地将ERC721代币的所有权从一个地址转移给另一个地址，并传递附加的数据。
    - 返回值类型：无
    - 用法：传入原所有者地址、目标地址、ERC721代币ID和字节数组作为参数，该函数将实现ERC721代币的所有权转移，并在目标地址是合约时，调用目标合约的**`onERC721Received`**函数，并传递附加的数据。

以上是ERC721合约中的所有方法及其返回值的描述。这些方法提供了ERC721代币的基本功能，包括查询代币信息、转移代币所有权、授权操作等。根据具体需求，还可以在合约中添加其他自定义的方法和事件来扩展功能。
